// routes/queue.js
// Turn-based invoice sending queue (WhatsApp + Email)
// All logic scoped by employees.shop_id
// Uses server-side setInterval to auto-advance turns

const express = require('express');
const router = express.Router();
const db = require('../db/pool');

// ---------- CONFIG ----------
const TICK_INTERVAL_MS = 5000;        // how often server checks turns
const BASE_TURN_SECONDS = 60;         // base turn length
const PER_INVOICE_SECONDS = 40;       // added per pending invoice
const EMERGENCY_TIMEOUT_SECONDS = 600; // 10 minutes

// In-memory state per shop (turn timers, emergency countdowns)
// shopState[shop_id] = { turnEndsAt, currentEmployeeId, emergencyPendingEmpId, emergencyExpiresAt, isUnlimited }
const shopState = {};

function getShopState(shop_id) {
  if (!shopState[shop_id]) {
    shopState[shop_id] = {
      currentEmployeeId: null,
      turnEndsAt: null,
      emergencyPendingEmpId: null,
      emergencyExpiresAt: null,
      isUnlimited: false,
    };
  }
  return shopState[shop_id];
}

// ---------- HELPERS ----------

// Count pending invoices (distinct invoice_no, not rows) for one employee.
// Excludes invoices the employee has manually hidden (hidden_from_queue = TRUE)
// so this count always agrees with what the Queue page actually shows.
async function pendingCount(emp_id) {
  const [rows] = await db.query(
    `SELECT COUNT(DISTINCT invoice_no) as cnt FROM sales
     WHERE sold_by = ?
       AND (whatsapp_status != 'delivered' OR email_status IN ('pending','sent'))
       AND hidden_from_queue = FALSE`,
    [emp_id]
  );
  return rows[0].cnt;
}

// Get all employees for a shop, in a stable order (by emp_id)
async function getShopEmployees(shop_id) {
  const [rows] = await db.query(
    `SELECT emp_id, emp_name, is_logged_in, skip_me, emergency_status, status
     FROM employees WHERE shop_id = ? ORDER BY emp_id ASC`,
    [shop_id]
  );
  return rows;
}

function calcTurnSeconds(pending) {
  return BASE_TURN_SECONDS + pending * PER_INVOICE_SECONDS;
}

// Should this employee be skipped entirely (silent)?
async function shouldSkip(emp) {
  if (!emp.is_logged_in) return true;
  if (emp.skip_me) return true;
  const pending = await pendingCount(emp.emp_id);
  if (pending === 0) return true;
  return false;
}

// Count how many employees currently qualify for a turn at all
// (logged in, not Skip Me, has pending invoices). Used to decide
// whether the active turn should be "Unlimited" (only one eligible
// employee, so there's no one to hand the turn to) or a normal countdown.
async function countEligibleEmployees(shop_id) {
  const employees = await getShopEmployees(shop_id);
  let count = 0;
  for (const e of employees) {
    if (!(await shouldSkip(e))) count++;
  }
  return count;
}

// ---------- CORE ROTATION ----------

// Move to the next eligible employee for a shop
async function advanceTurn(shop_id) {
  const state = getShopState(shop_id);
  const employees = await getShopEmployees(shop_id);

  if (employees.length === 0) {
    state.currentEmployeeId = null;
    state.turnEndsAt = null;
    state.isUnlimited = false;
    return;
  }

  // find current index (or start from beginning)
  let startIdx = 0;
  if (state.currentEmployeeId) {
    const idx = employees.findIndex(e => e.emp_id === state.currentEmployeeId);
    startIdx = idx >= 0 ? idx : 0;
  }

  // clear current turn flag on DB
  if (state.currentEmployeeId) {
    await db.query(
      `UPDATE employees
       SET is_current_turn = FALSE, turn_start_time = NULL, turn_end_time = NULL,
           emergency_status = CASE WHEN emergency_status = 'approved' THEN 'none' ELSE emergency_status END
       WHERE emp_id = ?`,
      [state.currentEmployeeId]
    );
  }

  let attempts = 0;
  let idx = startIdx;
  let nextEmp = null;

  while (attempts < employees.length) {
    idx = (idx + 1) % employees.length;
    const candidate = employees[idx];
    const skip = await shouldSkip(candidate);
    if (!skip) {
      nextEmp = candidate;
      break;
    }
    attempts++;
  }

  if (!nextEmp) {
    // nobody eligible right now
    state.currentEmployeeId = null;
    state.turnEndsAt = null;
    state.isUnlimited = false;
    return;
  }

  await startTurnFor(shop_id, nextEmp);
}

// Start a turn for a specific employee (normal rotation or emergency).
// If this employee is the only one currently eligible for a turn, the
// turn is "Unlimited" (no countdown) since there's no one to hand off to.
async function startTurnFor(shop_id, emp) {
  const state = getShopState(shop_id);
  const pending = await pendingCount(emp.emp_id);
  const eligibleCount = await countEligibleEmployees(shop_id);
  const isUnlimited = eligibleCount <= 1;

  const now = new Date();
  const endsAt = isUnlimited ? null : new Date(now.getTime() + calcTurnSeconds(pending) * 1000);

  state.currentEmployeeId = emp.emp_id;
  state.turnEndsAt = endsAt;
  state.isUnlimited = isUnlimited;

  await db.query(
    `UPDATE employees SET is_current_turn = TRUE, turn_start_time = ?, turn_end_time = ? WHERE emp_id = ?`,
    [now, endsAt, emp.emp_id]
  );

  // Frontend polls /queue/status and shows the toast itself
  // ("Your turn — N invoices to send")
}

// Force a turn to a specific employee immediately (emergency approved)
async function forceTurnTo(shop_id, emp_id) {
  const state = getShopState(shop_id);

  // end whoever's turn is active right now
  if (state.currentEmployeeId) {
    await db.query(
      `UPDATE employees SET is_current_turn = FALSE, turn_start_time = NULL, turn_end_time = NULL WHERE emp_id = ?`,
      [state.currentEmployeeId]
    );
  }

  const [rows] = await db.query(`SELECT * FROM employees WHERE emp_id = ?`, [emp_id]);
  const emp = rows[0];
  if (!emp) return;

  await startTurnFor(shop_id, emp);
}

// Check if the current turn should end early (all invoices resolved)
async function checkEarlyEnd(shop_id) {
  const state = getShopState(shop_id);
  if (!state.currentEmployeeId) return;

  const pending = await pendingCount(state.currentEmployeeId);
  if (pending === 0) {
    await advanceTurn(shop_id);
  }
}

// Main tick — called every TICK_INTERVAL_MS for every shop with activity
async function tickShop(shop_id) {
  const state = getShopState(shop_id);

  // 1. Emergency timeout check
  if (state.emergencyPendingEmpId && state.emergencyExpiresAt) {
    if (new Date() >= state.emergencyExpiresAt) {
      await db.query(
        `UPDATE employees SET emergency_status = 'none' WHERE emp_id = ?`,
        [state.emergencyPendingEmpId]
      );
      state.emergencyPendingEmpId = null;
      state.emergencyExpiresAt = null;
      // queue resumes normal rotation
      if (!state.currentEmployeeId) await advanceTurn(shop_id);
    }
    // while emergency is pending, queue stays PAUSED — don't advance turns
    return;
  }

  // 2. No active turn -> try to start one
  if (!state.currentEmployeeId) {
    await advanceTurn(shop_id);
    return;
  }

  // 3. Active turn -> check time / early end / re-check unlimited status
  if (state.isUnlimited) {
    // Was unlimited because only one employee was eligible. If a second
    // eligible employee has since shown up, re-start this same employee's
    // turn so they now get a normal countdown instead of staying unlimited.
    const eligibleCount = await countEligibleEmployees(shop_id);
    if (eligibleCount > 1) {
      await startTurnFor(shop_id, { emp_id: state.currentEmployeeId });
    }
    await checkEarlyEnd(shop_id);
    return;
  }

  if (state.turnEndsAt && new Date() >= state.turnEndsAt) {
    await advanceTurn(shop_id);
    return;
  }
  await checkEarlyEnd(shop_id);
}

// Run tick for every shop that currently has employees (simple polling approach)
async function tickAll() {
  try {
    const [rows] = await db.query(`SELECT DISTINCT shop_id FROM employees WHERE shop_id IS NOT NULL`);
    for (const row of rows) {
      await tickShop(row.shop_id);
    }
  } catch (err) {
    console.error('Queue tick error:', err);
  }
}

setInterval(tickAll, TICK_INTERVAL_MS);

// ---------- ROUTES ----------

// GET current queue status for a shop (used by employee-home.html + queue page)
router.get('/status/:shop_id', async (req, res) => {
  const shop_id = req.params.shop_id;
  const state = getShopState(shop_id);
  const employees = await getShopEmployees(shop_id);

  const queueOrder = [];
  for (const e of employees) {
    queueOrder.push({
      emp_id: e.emp_id,
      emp_name: e.emp_name,
      is_current_turn: e.emp_id === state.currentEmployeeId,
      pending: await pendingCount(e.emp_id),
    });
  }

  res.json({
    current_employee_id: state.currentEmployeeId,
    turn_ends_at: state.turnEndsAt,
    is_unlimited: !!state.isUnlimited,
    emergency_pending_for: state.emergencyPendingEmpId,
    emergency_expires_at: state.emergencyExpiresAt,
    queue: queueOrder,
  });
});

// GET one employee's own pending invoices, grouped by invoice_no
// Each invoice card = all sales rows sharing the same invoice_no
// Excludes invoices the employee has hidden (hidden_from_queue = TRUE) so
// this list always matches pendingCount() used by the Home tile.
router.get('/my-invoices/:emp_id', async (req, res) => {
  const { emp_id } = req.params;

  const [rows] = await db.query(
    `SELECT
       s.sale_id, s.invoice_no, s.sale_date, s.barcode, s.product_name,
       s.quantity, s.units, s.selling_price, s.discount, s.total_amount,
       s.payment_mode, s.customer_mobile, s.whatsapp_status, s.email_status,
       s.shop_id,
       c.customer_name,
       p.product_image
     FROM sales s
     LEFT JOIN customers c
       ON c.whatsapp_no = s.customer_mobile
     LEFT JOIN product_info p
       ON p.barcode = s.barcode AND p.shop_id = s.shop_id
     WHERE s.sold_by = ?
       AND (s.whatsapp_status != 'delivered' OR s.email_status IN ('pending','sent'))
       AND s.hidden_from_queue = FALSE
     ORDER BY s.invoice_no ASC, s.sale_id ASC`,
    [emp_id]
  );

  // Group flat rows into one card per invoice_no
  const invoiceMap = {};
  for (const row of rows) {
    if (!invoiceMap[row.invoice_no]) {
      invoiceMap[row.invoice_no] = {
        invoice_no: row.invoice_no,
        sale_date: row.sale_date,
        customer_mobile: row.customer_mobile,
        customer_name: row.customer_name || null,
        payment_mode: row.payment_mode,
        whatsapp_status: row.whatsapp_status,
        email_status: row.email_status,
        discount: 0,
        total_amount: 0,
        items: [],
      };
    }
    const inv = invoiceMap[row.invoice_no];
    inv.discount += Number(row.discount) || 0;
    inv.total_amount += Number(row.total_amount) || 0;
    inv.items.push({
      sale_id: row.sale_id,
      product_name: row.product_name,
      quantity: row.quantity,
      units: row.units,
      selling_price: row.selling_price,
      total_amount: row.total_amount,
      product_image: row.product_image || null,
    });
  }

  res.json(Object.values(invoiceMap));
});

// POST hide an invoice from the queue (the delete-icon action).
// Marks every sales row for this invoice_no as hidden — real backend
// state, not just localStorage — so Home tile and Queue page always agree.
router.post('/hide-invoice', async (req, res) => {
  const { invoice_no } = req.body;
  if (!invoice_no) return res.status(400).json({ success: false, message: 'invoice_no required' });
  await db.query(`UPDATE sales SET hidden_from_queue = TRUE WHERE invoice_no = ?`, [invoice_no]);
  res.json({ success: true });
});

// POST toggle "Skip Me"
router.post('/skip-me', async (req, res) => {
  const { emp_id, shop_id, value } = req.body; // value: true/false
  await db.query(`UPDATE employees SET skip_me = ? WHERE emp_id = ?`, [value, emp_id]);

  const state = getShopState(shop_id);

  // BUG FIX: if turning ON and this employee's turn is currently active -> end it now
  if (value === true && state.currentEmployeeId === emp_id) {
    await advanceTurn(shop_id);
  }

  res.json({ success: true });
});

// POST toggle "Emergency"
router.post('/emergency', async (req, res) => {
  const { emp_id, shop_id, value } = req.body; // value: true (request on) / false (off)
  const state = getShopState(shop_id);

  if (value === false) {
    await db.query(`UPDATE employees SET emergency_status = 'none' WHERE emp_id = ?`, [emp_id]);
    if (state.emergencyPendingEmpId === emp_id) {
      state.emergencyPendingEmpId = null;
      state.emergencyExpiresAt = null;
    }
    return res.json({ success: true });
  }

  // turning ON -> must have pending invoices
  const pending = await pendingCount(emp_id);
  if (pending === 0) {
    return res.status(400).json({ success: false, message: 'No pending invoices' });
  }

  await db.query(
    `UPDATE employees SET emergency_status = 'requesting', emergency_requested_at = NOW() WHERE emp_id = ?`,
    [emp_id]
  );

  state.emergencyPendingEmpId = emp_id;
  state.emergencyExpiresAt = new Date(Date.now() + EMERGENCY_TIMEOUT_SECONDS * 1000);

  res.json({ success: true, expires_at: state.emergencyExpiresAt });
});

// GET pending emergency request for owner (owner-home.html polls this)
router.get('/emergency-request/:shop_id', async (req, res) => {
  const state = getShopState(req.params.shop_id);
  if (!state.emergencyPendingEmpId) return res.json({ pending: false });

  const [rows] = await db.query(`SELECT emp_id, emp_name FROM employees WHERE emp_id = ?`, [state.emergencyPendingEmpId]);
  res.json({
    pending: true,
    employee: rows[0] || null,
    expires_at: state.emergencyExpiresAt,
  });
});

// POST owner responds to emergency request
router.post('/emergency-respond', async (req, res) => {
  const { shop_id, emp_id, approved } = req.body;
  const state = getShopState(shop_id);

  if (state.emergencyPendingEmpId !== emp_id) {
    return res.status(400).json({ success: false, message: 'No matching pending request' });
  }

  state.emergencyPendingEmpId = null;
  state.emergencyExpiresAt = null;

  if (approved) {
    await db.query(`UPDATE employees SET emergency_status = 'approved' WHERE emp_id = ?`, [emp_id]);
    await forceTurnTo(shop_id, emp_id);
    // toggle auto-turns-off once that turn completes — handled in tickShop/advanceTurn
  } else {
    await db.query(`UPDATE employees SET emergency_status = 'none' WHERE emp_id = ?`, [emp_id]);
    await advanceTurn(shop_id); // resume normal rotation
  }

  res.json({ success: true });
});

// POST mark a whole invoice's WhatsApp as sent (after employee clicks wa.me link)
// Updates every sale row sharing that invoice_no
router.post('/send-whatsapp', async (req, res) => {
  const { invoice_no } = req.body;
  await db.query(`UPDATE sales SET whatsapp_status = 'sent' WHERE invoice_no = ?`, [invoice_no]);
  res.json({ success: true });
});

// POST mark WhatsApp as delivered (manual employee confirmation) — whole invoice
router.post('/mark-delivered', async (req, res) => {
  const { invoice_no } = req.body;
  await db.query(`UPDATE sales SET whatsapp_status = 'delivered' WHERE invoice_no = ?`, [invoice_no]);
  res.json({ success: true });
});

// POST send email for a whole invoice (backend sends via Gmail)
router.post('/send-email', async (req, res) => {
  const { invoice_no } = req.body;
  try {
    // TODO: plug in real Gmail send logic here (Feature 2, not built yet)
    // const result = await sendInvoiceEmail(invoice_no);
    await db.query(`UPDATE sales SET email_status = 'sent' WHERE invoice_no = ?`, [invoice_no]);
    res.json({ success: true, status: 'sent' });
  } catch (err) {
    await db.query(`UPDATE sales SET email_status = 'failed' WHERE invoice_no = ?`, [invoice_no]);
    res.json({ success: true, status: 'failed' });
  }
});

module.exports = router;
