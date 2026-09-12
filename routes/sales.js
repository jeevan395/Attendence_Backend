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
    let query = `
      SELECT s.product_name, s.quantity, s.total_amount, s.payment_mode, s.batch_no,
             s.sold_by, s.created_at, s.split_side, sls.Product_Image
      FROM sales s
      LEFT JOIN stock_live_status sls ON s.batch_no = sls.batch_info
      WHERE 1=1
    `;
    const params = [];
    if (emp_id) {
      const ids = emp_id.split(',').map(s => s.trim()).filter(Boolean);
      query += ` AND s.sold_by IN (${ids.map(()=>'?').join(',')})`;
      params.push(...ids);
    }
    if (product) {
      query += ' AND s.product_name LIKE ?';
      params.push(`%${product}%`);
    }
    if (location) {
      query += ' AND s.split_side = ?';
      params.push(location);
    }
    if (from) {
      query += " AND CONVERT_TZ(s.created_at, '+00:00', '+05:30') >= ?";
      params.push(`${from} 00:00:00`);
    }
    if (to) {
      query += " AND CONVERT_TZ(s.created_at, '+00:00', '+05:30') <= ?";
      params.push(`${to} 23:59:59`);
    }
    query += ' ORDER BY s.created_at DESC';
    const [rows] = await pool.query(query, params);
    const formatted = rows.map(r => ({
      product: r.product_name,
      quantity: Number(r.quantity),
      totalAmount: Number(r.total_amount),
      paymentMode: r.payment_mode,
      batchNo: r.batch_no,
      source: r.sold_by,
      location: r.split_side,
      dateTime: r.created_at,
      image: r.Product_Image || null
    }));
    res.json({ data: formatted });
  } catch (err) {
    console.error('Error in /api/sales:', err);
    res.status(500).json({ error: 'Failed to fetch sales data' });
  }
});

module.exports = router;
