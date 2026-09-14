// routes/queue.js
// Turn-based invoice sending queue (WhatsApp + Email)
// All logic scoped by employees.shop_id
// Uses server-side setInterval to auto-advance turns

const express = require('express');
const router = express.Router();
const db = require('../db/pool');

// ---------- CONFIG ----------
const TICK_INTERVAL_MS = 5000;         // how often server checks turns
const BASE_TURN_SECONDS = 60;          // 1 min minimum, always
const PER_EXTRA_INVOICE_SECONDS = 15;  // +15s per pending invoice beyond the first
const EMERGENCY_REQUEST_TIMEOUT_SECONDS = 600; // 10 min for owner to respond to request

// In-memory state per shop
// shopState[shop_id] = {
//   currentEmployeeId, turnEndsAt, isUnlimited,
//   emergencyPendingEmpId, emergencyExpiresAt,   // awaiting owner response
//   emergencyActiveEmpId,                        // owner approved, emergency turn running
//   pausedEmployeeId, pausedRemainingSeconds      // normal turn paused for emergency, to resume
// }
const shopState = {};

function getShopState(shop_id) {
  if (!shopState[shop_id]) {
    shopState[shop_id] = {
      currentEmployeeId: null,
      turnEndsAt: null,
      isUnlimited: false,
      emergencyPendingEmpId: null,
      emergencyExpiresAt: null,
      emergencyActiveEmpId: null,
      pausedEmployeeId: null,
      pausedRemainingSeconds: null,
    };
  }
  return shopState[shop_id];
}

// ---------- HELPERS ----------

// Count pending invoices (distinct invoice_no) for one employee, scoped to shop_id.
async function pendingCount(shop_id, emp_id) {
  const [rows] = await db.query(
    `SELECT COUNT(DISTINCT invoice_no) as cnt FROM sales
     WHERE sold_by = ? AND shop_id = ?
       AND (whatsapp_status != 'delivered' OR email_status IN ('pending','sent'))
       AND hidden_from_queue = FALSE`,
    [emp_id, shop_id]
  );
  return rows[0].cnt;
}

// Get all employees for a shop, stable table order
async function getShopEmployees(shop_id) {
  const [rows] = await db.query(
    `SELECT emp_id, emp_name, is_logged_in, skip_me, emergency_status, status
     FROM employees WHERE shop_id = ? ORDER BY emp_id ASC`,
    [shop_id]
  );
  return rows;
}

// Base + 15s per record after the first. 0 pending = 0 (not eligible anyway).
function calcTurnSeconds(pending) {
  if (pending <= 0) return 0;
  return BASE_TURN_SECONDS + (pending - 1) * PER_EXTRA_INVOICE_SECONDS;
}

// Employees + their pending count + eligibility, computed together (one query pass)
async function getEnrichedEmployees(shop_id) {
  const employees = await getShopEmployees(shop_id);
  const enriched = [];
  for (const e of employees) {
    const pending = await pendingCount(shop_id, e.emp_id);
    const eligible = !!e.is_logged_in && !e.skip_me && pending > 0;
    enriched.push({ ...e, pending, eligible });
  }
  return enriched;
}

// ---------- CORE ROTATION ----------

async function advanceTurn(shop_id) {
  const state = getShopState(shop_id);
  const enriched = await getEnrichedEmployees(shop_id);

  if (enriched.length === 0) {
    state.currentEmployeeId = null;
    state.turnEndsAt = null;
    state.isUnlimited = false;
    return;
  }

  let startIdx = 0;
  if (state.currentEmployeeId) {
    const idx = enriched.findIndex(e => e.emp_id === state.currentEmployeeId);
    startIdx = idx >= 0 ? idx : 0;
  }

  if (state.currentEmployeeId) {
    await db.query(
      `UPDATE employees SET is_current_turn = FALSE, turn_start_time = NULL, turn_end_time = NULL
       WHERE emp_id = ? AND shop_id = ?`,
      [state.currentEmployeeId, shop_id]
    );
  }

  let nextEmp = null;
  for (let step = 1; step <= enriched.length; step++) {
    const idx = (startIdx + step) % enriched.length;
    if (enriched[idx].eligible) { nextEmp = enriched[idx]; break; }
  }

  if (!nextEmp) {
    state.currentEmployeeId = null;
    state.turnEndsAt = null;
    state.isUnlimited = false;
    return;
  }

  await startTurnFor(shop_id, nextEmp, enriched);
}

// Start a normal-rotation turn. isUnlimited only applies here (never during emergency).
async function startTurnFor(shop_id, emp, enriched) {
  const state = getShopState(shop_id);
  if (!enriched) enriched = await getEnrichedEmployees(shop_id);

  const empData = enriched.find(e => e.emp_id === emp.emp_id);
  const pending = empData ? empData.pending : await pendingCount(shop_id, emp.emp_id);
  const eligibleCount = enriched.filter(e => e.eligible).length;
  const isUnlimited = eligibleCount <= 1;

  const now = new Date();
  const endsAt = isUnlimited ? null : new Date(now.getTime() + calcTurnSeconds(pending) * 1000);

  state.currentEmployeeId = emp.emp_id;
  state.turnEndsAt = endsAt;
  state.isUnlimited = isUnlimited;

  await db.query(
    `UPDATE employees SET is_current_turn = TRUE, turn_start_time = ?, turn_end_time = ?
     WHERE emp_id = ? AND shop_id = ?`,
    [now, endsAt, emp.emp_id, shop_id]
  );
}

// Check if current (normal-rotation) turn should end early
async function checkEarlyEnd(shop_id) {
  const state = getShopState(shop_id);
  if (!state.currentEmployeeId) return;
  const pending = await pendingCount(shop_id, state.currentEmployeeId);
  if (pending === 0) await advanceTurn(shop_id);
}

// ---------- EMERGENCY ----------

// Owner approved -> pause whoever's turn it is (save remaining time), give emergency employee a real countdown turn
async function startEmergencyTurn(shop_id, emp_id) {
  const state = getShopState(shop_id);

  // Pause current normal turn (only if it's a real countdown turn, not unlimited, and not the same employee)
  if (state.currentEmployeeId && state.currentEmployeeId !== emp_id && !state.isUnlimited && state.turnEndsAt) {
    const remaining = Math.max(0, Math.round((new Date(state.turnEndsAt) - new Date()) / 1000));
    state.pausedEmployeeId = state.currentEmployeeId;
    state.pausedRemainingSeconds = remaining;
  } else {
    state.pausedEmployeeId = null;
    state.pausedRemainingSeconds = null;
  }

  if (state.currentEmployeeId) {
    await db.query(
      `UPDATE employees SET is_current_turn = FALSE, turn_start_time = NULL, turn_end_time = NULL
       WHERE emp_id = ? AND shop_id = ?`,
      [state.currentEmployeeId, shop_id]
    );
  }

  const pending = await pendingCount(shop_id, emp_id);
  const now = new Date();
  const endsAt = new Date(now.getTime() + calcTurnSeconds(pending) * 1000);

  state.currentEmployeeId = emp_id;
  state.turnEndsAt = endsAt;
  state.isUnlimited = false;
  state.emergencyActiveEmpId = emp_id;

  await db.query(
    `UPDATE employees SET is_current_turn = TRUE, turn_start_time = ?, turn_end_time = ?, emergency_status = 'approved'
     WHERE emp_id = ? AND shop_id = ?`,
    [now, endsAt, emp_id, shop_id]
  );
}

// Emergency turn finished (time up or early finish) -> resume where paused employee left off
async function endEmergencyAndResume(shop_id) {
  const state = getShopState(shop_id);
  const empId = state.emergencyActiveEmpId;

  await db.query(
    `UPDATE employees SET is_current_turn = FALSE, turn_start_time = NULL, turn_end_time = NULL, emergency_status = 'none'
     WHERE emp_id = ? AND shop_id = ?`,
    [empId, shop_id]
  );

  state.emergencyActiveEmpId = null;
  state.currentEmployeeId = null;
  state.turnEndsAt = null;
  state.isUnlimited = false;

  const pausedId = state.pausedEmployeeId;
  const pausedRemaining = state.pausedRemainingSeconds;
  state.pausedEmployeeId = null;
  state.pausedRemainingSeconds = null;

  if (pausedId && pausedRemaining > 0) {
    const enriched = await getEnrichedEmployees(shop_id);
    const pausedEmp = enriched.find(e => e.emp_id === pausedId);
    if (pausedEmp && pausedEmp.eligible) {
      const now = new Date();
      const endsAt = new Date(now.getTime() + pausedRemaining * 1000);
      state.currentEmployeeId = pausedEmp.emp_id;
      state.turnEndsAt = endsAt;
      state.isUnlimited = false;
      await db.query(
        `UPDATE employees SET is_current_turn = TRUE, turn_start_time = ?, turn_end_time = ?
         WHERE emp_id = ? AND shop_id = ?`,
        [now, endsAt, pausedEmp.emp_id, shop_id]
      );
      return;
    }
  }
  // paused employee no longer eligible (or nothing was paused) -> normal rotation picks next
  await advanceTurn(shop_id);
}

// ---------- TICK ----------

async function tickShop(shop_id) {
  const state = getShopState(shop_id);

  // Emergency REQUEST timeout (owner didn't respond) — queue keeps running normally meanwhile
  if (state.emergencyPendingEmpId && state.emergencyExpiresAt && new Date() >= state.emergencyExpiresAt) {
    await db.query(`UPDATE employees SET emergency_status = 'none' WHERE emp_id = ?`, [state.emergencyPendingEmpId]);
    state.emergencyPendingEmpId = null;
    state.emergencyExpiresAt = null;
  }

  // Emergency ACTIVE (approved) — only manage that one employee's turn, everyone else stays paused
  if (state.emergencyActiveEmpId) {
    const pending = await pendingCount(shop_id, state.emergencyActiveEmpId);
    const timeUp = state.turnEndsAt && new Date() >= state.turnEndsAt;
    if (pending === 0 || timeUp) {
      await endEmergencyAndResume(shop_id);
    }
    return;
  }

  // Normal rotation
  if (!state.currentEmployeeId) {
    await advanceTurn(shop_id);
    return;
  }

  if (state.isUnlimited) {
    const enriched = await getEnrichedEmployees(shop_id);
    const eligibleCount = enriched.filter(e => e.eligible).length;
    if (eligibleCount > 1) {
      const emp = enriched.find(e => e.emp_id === state.currentEmployeeId);
      if (emp) await startTurnFor(shop_id, emp, enriched);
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

// GET current queue status for a shop — includes wait-time for every non-current employee
router.get('/status/:shop_id', async (req, res) => {
  const shop_id = req.params.shop_id;
  const state = getShopState(shop_id);
  const enriched = await getEnrichedEmployees(shop_id);

  const currentIdx = enriched.findIndex(e => e.emp_id === state.currentEmployeeId);
  const remainingSeconds = state.turnEndsAt
    ? Math.max(0, Math.round((new Date(state.turnEndsAt) - new Date()) / 1000))
    : 0;

  const queueOrder = enriched.map((e, i) => {
    if (e.emp_id === state.currentEmployeeId) {
      return {
        emp_id: e.emp_id,
        emp_name: e.emp_name,
        pending: e.pending,
        is_current_turn: true,
        is_unlimited: !!state.isUnlimited,
        wait_seconds: state.isUnlimited ? null : remainingSeconds,
      };
    }
    if (!e.eligible || currentIdx === -1) {
      return {
        emp_id: e.emp_id, emp_name: e.emp_name, pending: e.pending,
        is_current_turn: false, is_unlimited: false, wait_seconds: null,
      };
    }
    // cumulative wait: current holder's remaining + everyone eligible strictly between
    let total = remainingSeconds;
    let idx = currentIdx;
    for (let step = 0; step < enriched.length; step++) {
      idx = (idx + 1) % enriched.length;
      if (idx === i) break;
      if (enriched[idx].eligible) total += calcTurnSeconds(enriched[idx].pending);
    }
    return {
      emp_id: e.emp_id, emp_name: e.emp_name, pending: e.pending,
      is_current_turn: false, is_unlimited: false, wait_seconds: total,
    };
  });

  res.json({
    current_employee_id: state.currentEmployeeId,
    turn_ends_at: state.turnEndsAt,
    is_unlimited: !!state.isUnlimited,
    emergency_pending_for: state.emergencyPendingEmpId,
    emergency_expires_at: state.emergencyExpiresAt,
    emergency_active_for: state.emergencyActiveEmpId,
    queue: queueOrder,
  });
});

// GET one employee's own pending invoices, grouped by invoice_no — scoped to shop_id
router.get('/my-invoices/:shop_id/:emp_id', async (req, res) => {
  const { shop_id, emp_id } = req.params;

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
     WHERE s.sold_by = ? AND s.shop_id = ?
       AND (s.whatsapp_status != 'delivered' OR s.email_status IN ('pending','sent'))
       AND s.hidden_from_queue = FALSE
     ORDER BY s.invoice_no ASC, s.sale_id ASC`,
    [emp_id, shop_id]
  );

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

// POST hide an invoice from the queue — scoped to shop_id
router.post('/hide-invoice', async (req, res) => {
  const { invoice_no, shop_id } = req.body;
  if (!invoice_no || !shop_id) return res.status(400).json({ success: false, message: 'invoice_no and shop_id required' });
  await db.query(`UPDATE sales SET hidden_from_queue = TRUE WHERE invoice_no = ? AND shop_id = ?`, [invoice_no, shop_id]);
  res.json({ success: true });
});

// POST toggle "Skip Me"
router.post('/skip-me', async (req, res) => {
  const { emp_id, shop_id, value } = req.body;
  await db.query(`UPDATE employees SET skip_me = ? WHERE emp_id = ? AND shop_id = ?`, [value, emp_id, shop_id]);

  const state = getShopState(shop_id);
  if (value === true && state.currentEmployeeId === emp_id && !state.emergencyActiveEmpId) {
    await advanceTurn(shop_id);
  }
  res.json({ success: true });
});

// POST request Emergency (does NOT pause the queue — queue keeps running until owner approves)
router.post('/emergency', async (req, res) => {
  const { emp_id, shop_id, value } = req.body;
  const state = getShopState(shop_id);

  if (value === false) {
    await db.query(`UPDATE employees SET emergency_status = 'none' WHERE emp_id = ? AND shop_id = ?`, [emp_id, shop_id]);
    if (state.emergencyPendingEmpId === emp_id) {
      state.emergencyPendingEmpId = null;
      state.emergencyExpiresAt = null;
    }
    return res.json({ success: true });
  }

  const pending = await pendingCount(shop_id, emp_id);
  if (pending === 0) {
    return res.status(400).json({ success: false, message: 'No pending invoices' });
  }

  await db.query(
    `UPDATE employees SET emergency_status = 'requesting', emergency_requested_at = NOW()
     WHERE emp_id = ? AND shop_id = ?`,
    [emp_id, shop_id]
  );

  state.emergencyPendingEmpId = emp_id;
  state.emergencyExpiresAt = new Date(Date.now() + EMERGENCY_REQUEST_TIMEOUT_SECONDS * 1000);

  res.json({ success: true, expires_at: state.emergencyExpiresAt });
});

// GET pending emergency request for owner
router.get('/emergency-request/:shop_id', async (req, res) => {
  const shop_id = req.params.shop_id;
  const state = getShopState(shop_id);
  if (!state.emergencyPendingEmpId) return res.json({ pending: false });

  const [rows] = await db.query(
    `SELECT emp_id, emp_name FROM employees WHERE emp_id = ? AND shop_id = ?`,
    [state.emergencyPendingEmpId, shop_id]
  );
  res.json({
    pending: true,
    employee: rows[0] || null,
    expires_at: state.emergencyExpiresAt,
  });
});

// POST owner responds to emergency request — approval pauses everyone else and resumes them after
router.post('/emergency-respond', async (req, res) => {
  const { shop_id, emp_id, approved } = req.body;
  const state = getShopState(shop_id);

  if (state.emergencyPendingEmpId !== emp_id) {
    return res.status(400).json({ success: false, message: 'No matching pending request' });
  }

  state.emergencyPendingEmpId = null;
  state.emergencyExpiresAt = null;

  if (approved) {
    await startEmergencyTurn(shop_id, emp_id);
  } else {
    await db.query(`UPDATE employees SET emergency_status = 'none' WHERE emp_id = ? AND shop_id = ?`, [emp_id, shop_id]);
  }

  res.json({ success: true });
});

// POST mark a whole invoice's WhatsApp as sent — scoped to shop_id
router.post('/send-whatsapp', async (req, res) => {
  const { invoice_no, shop_id } = req.body;
  await db.query(`UPDATE sales SET whatsapp_status = 'sent' WHERE invoice_no = ? AND shop_id = ?`, [invoice_no, shop_id]);
  res.json({ success: true });
});

// POST mark WhatsApp as delivered — scoped to shop_id
router.post('/mark-delivered', async (req, res) => {
  const { invoice_no, shop_id } = req.body;
  await db.query(`UPDATE sales SET whatsapp_status = 'delivered' WHERE invoice_no = ? AND shop_id = ?`, [invoice_no, shop_id]);
  res.json({ success: true });
});

// POST send email for a whole invoice — scoped to shop_id
router.post('/send-email', async (req, res) => {
  const { invoice_no, shop_id } = req.body;
  try {
    // TODO: plug in real email send logic here (not built yet)
    await db.query(`UPDATE sales SET email_status = 'sent' WHERE invoice_no = ? AND shop_id = ?`, [invoice_no, shop_id]);
    res.json({ success: true, status: 'sent' });
  } catch (err) {
    await db.query(`UPDATE sales SET email_status = 'failed' WHERE invoice_no = ? AND shop_id = ?`, [invoice_no, shop_id]);
    res.json({ success: true, status: 'failed' });
  }
});

module.exports = router;
