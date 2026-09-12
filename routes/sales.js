const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

router.get('/products', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT DISTINCT product_name FROM sales ORDER BY product_name');
    res.json({ data: rows.map(r => r.product_name) });
  } catch (err) {
    console.error('Error in /api/sales/products:', err);
    res.status(500).json({ error: 'Failed to fetch product list' });
  }
});

router.get('/', async (req, res) => {
  try {
    const { emp_id, product, from, to, location } = req.query;
    let query = 'SELECT product_name, quantity, total_amount, payment_mode, batch_no, sold_by, created_at, split_side FROM sales WHERE 1=1';
    const params = [];
    if (emp_id) {
      const ids = emp_id.split(',').map(s => s.trim()).filter(Boolean);
      query += ` AND sold_by IN (${ids.map(()=>'?').join(',')})`;
      params.push(...ids);
    }
    if (product) {
      query += ' AND product_name LIKE ?';
      params.push(`%${product}%`);
    }
    if (location) {
      query += ' AND split_side = ?';
      params.push(location);
    }
    if (from) {
      query += " AND CONVERT_TZ(created_at, '+00:00', '+05:30') >= ?";
      params.push(`${from} 00:00:00`);
    }
    if (to) {
      query += " AND CONVERT_TZ(created_at, '+00:00', '+05:30') <= ?";
      params.push(`${to} 23:59:59`);
    }
    query += ' ORDER BY created_at DESC';
    const [rows] = await pool.query(query, params);
    const formatted = rows.map(r => ({
      product: r.product_name,
      quantity: Number(r.quantity),
      totalAmount: Number(r.total_amount),
      paymentMode: r.payment_mode,
      batchNo: r.batch_no,
      source: r.sold_by,
      location: r.split_side,
      dateTime: r.created_at
    }));
    res.json({ data: formatted });
  } catch (err) {
    console.error('Error in /api/sales:', err);
    res.status(500).json({ error: 'Failed to fetch sales data' });
  }
});

module.exports = router;
