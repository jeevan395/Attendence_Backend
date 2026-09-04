const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

function getISTDateString() {
  const now = new Date();
  const utcMs = now.getTime() + (now.getTimezoneOffset() * 60000);
  const istMs = utcMs + (5.5 * 60 * 60000);
  const ist = new Date(istMs);
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

router.get('/', async (req, res) => {
  try {
    const { scope = 'today', emp_id, from, to } = req.query;
    const params = [];
    let dateFilter = '';
    if (scope === 'today') {
      dateFilter = 'AND login_date = ?';
      params.push(getISTDateString());
    } else {
      if (from) {
        dateFilter += ' AND login_date >= ?';
        params.push(from);
      }
      if (to) {
        dateFilter += ' AND login_date <= ?';
        params.push(to);
      }
    }
    let empFilter = '';
    if (emp_id && emp_id !== 'all') {
      empFilter = 'AND emp_id = ?';
      params.push(emp_id);
    }
    const groupCols = scope === 'today' ? 'emp_id, emp_name' : 'emp_id, emp_name, login_date';
    const dateSelect = scope === 'today' ? '' : 'login_date,';
    const orderBy = scope === 'today' ? 'first_login DESC' : 'login_date DESC, first_login DESC';
    const sql = `
      SELECT
        emp_id,
        emp_name,
        ${dateSelect}
        MIN(login_time) AS first_login,
        MAX(
          CASE
            WHEN logout_time IS NULL OR logout_time = '0000-00-00 00:00:00'
            THEN NULL ELSE logout_time
          END
        ) AS last_logout,
        SUM(COALESCE(duration_seconds, 0)) AS total_seconds,
        MAX(
          CASE
            WHEN logout_time IS NULL OR logout_time = '0000-00-00 00:00:00'
            THEN 1 ELSE 0
          END
        ) AS is_active
      FROM sessions
      WHERE 1=1 ${dateFilter} ${empFilter}
      GROUP BY ${groupCols}
      ORDER BY ${orderBy}
      LIMIT 500
    `;
    const [rows] = await pool.query(sql, params);
    const result = rows.map(r => ({
      empId: r.emp_id,
      empName: r.emp_name,
      date: r.login_date || null,
      firstLogin: r.first_login,
      lastLogout: r.last_logout,
      totalSeconds: Number(r.total_seconds) || 0,
      active: !!r.is_active
    }));
    res.json({ scope, count: result.length, data: result });
  } catch (err) {
    console.error('summary error', err);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});
module.exports = router;
