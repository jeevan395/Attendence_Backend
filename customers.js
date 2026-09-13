const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

// ============================================================
// GET /api/customers/:whatsapp_no?shop_id=BSS001
// Lookup a customer by WhatsApp number for the Sales page.
// Returns 404 if not found (frontend then shows "add new customer").
// ============================================================
router.get('/:whatsapp_no', async (req, res) => {
  try {
    const { whatsapp_no } = req.params;
    const shopId = (req.query.shop_id || 'BSS001').trim().toUpperCase();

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
// POST /api/customers
// Create a new customer (used by the inline "add new customer" flow).
// Body: { customer_name, whatsapp_no, gmail, address, gender, shop_id }
// ============================================================
router.post('/', async (req, res) => {
  try {
    const { customer_name, whatsapp_no, gmail, address, gender } = req.body;
    const shopId = (req.body.shop_id || 'BSS001').trim().toUpperCase();

    if (!customer_name || !whatsapp_no) {
      return res.status(400).json({ error: 'customer_name and whatsapp_no are required' });
    }

    // Prevent duplicate whatsapp_no for the same shop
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

module.exports = router;
