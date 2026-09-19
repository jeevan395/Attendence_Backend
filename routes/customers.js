const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const { sendCustomerEmail } = require('./utils/customerMailer');

const INACTIVE_DAYS = 30;

// ============================================================
// GET /api/customers/:whatsapp_no  (existing - unchanged)
// ============================================================
router.get('/:whatsapp_no', async (req, res) => {
  try {
    const { whatsapp_no } = req.params;
        if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();

    const [rows] = await pool.query(
      `SELECT id, customer_name, whatsapp_no, gmail, address, gender, due_amount
       FROM customers
       WHERE whatsapp_no = ? AND shop_id = ? AND is_deleted = 0
       LIMIT 1`,
      [whatsapp_no, shopId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    res.json({ data: rows[0] });
  } catch (err) {
    console.error('Error in GET /api/customers/:whatsapp_no:', err);
    res.status(500).json({ error: 'Failed to fetch customer' });
  }
});

// ============================================================
// POST /api/customers  (existing - unchanged)
// ============================================================
router.post('/', async (req, res) => {
  try {
    const { customer_name, whatsapp_no, gmail, address, gender } = req.body;
        if (!req.body.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.body.shop_id.trim().toUpperCase();

    if (!customer_name || !whatsapp_no) {
      return res.status(400).json({ error: 'customer_name and whatsapp_no are required' });
    }

    const [existing] = await pool.query(
      `SELECT id FROM customers WHERE whatsapp_no = ? AND shop_id = ? AND is_deleted = 0`,
      [whatsapp_no, shopId]
    );
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Customer with this WhatsApp number already exists' });
    }

    const [result] = await pool.query(
      `INSERT INTO customers (customer_name, whatsapp_no, gmail, address, gender, created_at, updated_at, shop_id)
       VALUES (?, ?, ?, ?, ?, NOW(), NOW(), ?)`,
      [customer_name, whatsapp_no, gmail || null, address || null, gender || null, shopId]
    );

    res.json({
      success: true,
      data: { id: result.insertId, customer_name, whatsapp_no, gmail, address, gender }
    });
  } catch (err) {
    console.error('Error in POST /api/customers:', err);
    res.status(500).json({ error: 'Failed to create customer' });
  }
});

// ============================================================
// PUT /api/customers/:whatsapp_no  (existing - unchanged)
// ============================================================
router.put('/:whatsapp_no', async (req, res) => {
  try {
    const { whatsapp_no } = req.params;
    if (!req.body.shop_id) return res.status(400).json({ error: 'shop_id is required' });
const shopId = req.body.shop_id.trim().toUpperCase();
    const { gmail, due_amount } = req.body;

    const fields = [];
    const values = [];

    if (gmail !== undefined) {
      fields.push('gmail = ?');
      values.push(gmail);
    }
    if (due_amount !== undefined) {
      fields.push('due_amount = ?', 'due_updated_at = NOW()');
      values.push(due_amount);
    }

    if (fields.length === 0) {
      return res.status(400).json({ error: 'Nothing to update' });
    }

    values.push(whatsapp_no, shopId);

    const [result] = await pool.query(
      `UPDATE customers SET ${fields.join(', ')}, updated_at = NOW()
       WHERE whatsapp_no = ? AND shop_id = ? AND is_deleted = 0`,
      values
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Error in PUT /api/customers/:whatsapp_no:', err);
    res.status(500).json({ error: 'Failed to update customer' });
  }
});

// ============================================================
// GET /api/customers/list/all?shop_id=BSS001
// Returns every customer for the Customers page, with
// total_spent / visits / last_visit calculated from sales,
// plus an `inactive` flag (no purchase in INACTIVE_DAYS days).
// ============================================================
router.get('/list/all', async (req, res) => {
  try {
        if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();

    const [rows] = await pool.query(
      `SELECT
         c.id, c.customer_name, c.whatsapp_no, c.gmail, c.due_amount,
         c.last_due_reminder_at, c.last_credit_reminder_at,
         c.last_inactive_msg_at, c.last_general_msg_at, c.last_offer_at,
         COALESCE(s.total_spent, 0) AS total_spent,
         COALESCE(s.visits, 0) AS visits,
         s.last_visit
       FROM customers c
       LEFT JOIN (
         SELECT customer_mobile,
                SUM(total_amount) AS total_spent,
                COUNT(DISTINCT invoice_no) AS visits,
                MAX(sale_date) AS last_visit
         FROM sales
         WHERE shop_id = ?
         GROUP BY customer_mobile
       ) s ON s.customer_mobile = c.whatsapp_no
       WHERE c.shop_id = ? AND c.is_deleted = 0
       ORDER BY c.customer_name ASC`,
      [shopId, shopId]
    );

    const now = Date.now();
    const data = rows.map(r => {
      const lastVisitMs = r.last_visit ? new Date(r.last_visit).getTime() : null;
      const daysSinceVisit = lastVisitMs ? Math.floor((now - lastVisitMs) / 86400000) : null;
      return {
        ...r,
        inactive: daysSinceVisit !== null && daysSinceVisit >= INACTIVE_DAYS,
        days_since_visit: daysSinceVisit
      };
    });

    res.json({ data, count: data.length });
  } catch (err) {
    console.error('Error in GET /api/customers/list/all:', err);
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
});

// ============================================================
// POST /api/customers/send-offer
// Body: { shop_id, subject, message, attachment?: {name, content(base64)} }
// Sends the offer email to every customer with a saved gmail,
// then sets last_offer_at = NOW() for each successful send.
// ============================================================
router.post('/send-offer', async (req, res) => {
  try {
        if (!req.body.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.body.shop_id.trim().toUpperCase();
    const { subject, message, attachment } = req.body;

    if (!subject || !message) {
      return res.status(400).json({ error: 'subject and message are required' });
    }

    const [rows] = await pool.query(
      `SELECT whatsapp_no, gmail FROM customers
       WHERE shop_id = ? AND is_deleted = 0`,
      [shopId]
    );

    const withEmail = rows.filter(r => r.gmail);
    const skipped = rows.length - withEmail.length;

    let sentCount = 0;
    for (const c of withEmail) {
      try {
        await sendCustomerEmail(c.gmail, { subject, message, attachment }, shopId);
        await pool.query(
          `UPDATE customers SET last_offer_at = NOW() WHERE whatsapp_no = ? AND shop_id = ?`,
          [c.whatsapp_no, shopId]
        );
        sentCount++;
      } catch (e) {
        console.error(`Offer email failed for ${c.whatsapp_no}:`, e.message);
      }
    }

    res.json({
      success: true,
      sent: sentCount,
      skipped_no_email: skipped,
      failed: withEmail.length - sentCount
    });
  } catch (err) {
    console.error('Error in POST /api/customers/send-offer:', err);
    res.status(500).json({ error: 'Failed to send offer' });
  }
});

// ============================================================
// POST /api/customers/send-bulk
// Body: { shop_id, subject, attachment?, items: [
//   { whatsapp_no, message, type }   // type: due | credit | inactive | general
// ]}
// Each item's message is already personalized on the frontend.
// Sends individually, then updates the matching last_*_at column.
// ============================================================
router.post('/send-bulk', async (req, res) => {
  try {
        if (!req.body.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.body.shop_id.trim().toUpperCase();
    const { subject, items, attachment } = req.body;

    if (!subject || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'subject and items[] are required' });
    }

    const columnByType = {
      due: 'last_due_reminder_at',
      credit: 'last_credit_reminder_at',
      inactive: 'last_inactive_msg_at',
      general: 'last_general_msg_at'
    };

    const [custRows] = await pool.query(
      `SELECT whatsapp_no, gmail FROM customers WHERE shop_id = ? AND is_deleted = 0`,
      [shopId]
    );
    const emailByMobile = {};
    custRows.forEach(c => { emailByMobile[c.whatsapp_no] = c.gmail; });

    let sent = 0, skipped = 0, failed = 0;

    for (const item of items) {
      const toEmail = emailByMobile[item.whatsapp_no];
      if (!toEmail) { skipped++; continue; }

      try {
        await sendCustomerEmail(toEmail, { subject, message: item.message, attachment }, shopId);
        const col = columnByType[item.type] || columnByType.general;
        await pool.query(
          `UPDATE customers SET ${col} = NOW() WHERE whatsapp_no = ? AND shop_id = ?`,
          [item.whatsapp_no, shopId]
        );
        sent++;
      } catch (e) {
        console.error(`Bulk email failed for ${item.whatsapp_no}:`, e.message);
        failed++;
      }
    }

    res.json({ success: true, sent, skipped_no_email: skipped, failed });
  } catch (err) {
    console.error('Error in POST /api/customers/send-bulk:', err);
    res.status(500).json({ error: 'Failed to send emails' });
  }
});

module.exports = router;
