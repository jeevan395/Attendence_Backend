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
    const { emp_id, product, from, to } = req.query;
    let query = 'SELECT product_name, quantity, total_amount, sold_by, created_at FROM sales WHERE 1=1';
    const params = [];
    if (emp_id) {
      query += ' AND sold_by = ?';
      params.push(emp_id);
    }
    if (product) {
      query += ' AND product_name LIKE ?';
      params.push(`%${product}%`);
    }
    if (from) {
      query += ' AND created_at >= ?';
      params.push(`${from} 00:00:00`);
    }
    if (to) {
      query += ' AND created_at <= ?';
      params.push(`${to} 23:59:59`);
    }
    query += ' ORDER BY created_at DESC';
    const [rows] = await pool.query(query, params);
    let empMap = {};
    try {
      const [empRows] = await pool.query('SELECT * FROM employees');
      empRows.forEach(e => {
        const id = e.emp_id || e.EMP_ID || e['EMP ID'] || e.empId || e.id;
        const name = e.emp_name || e.EMP_NAME || e['EMP Name'] || e.empName || e.name;
        if (id) empMap[id] = name || id;
      });
    } catch (e) {}
    const formatted = rows.map(r => ({
      product: r.product_name,
      quantity: Number(r.quantity),
      totalAmount: Number(r.total_amount),
      empId: r.sold_by,
      empName: empMap[r.sold_by] || r.sold_by,
      dateTime: r.created_at
    }));
    res.json({ data: formatted });
  } catch (err) {
    console.error('Error in /api/sales:', err);
    res.status(500).json({ error: 'Failed to fetch sales data' });
  }
});

module.exports = router;
