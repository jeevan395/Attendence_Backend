const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

router.get('/', async (req, res) => {
  try {
    const { emp_id, from_time, to_time } = req.query;

    const params = [];
    let filters = "WHERE login_date = CURDATE()";

    if (emp_id && emp_id !== 'all') {
      filters += ' AND emp_id = ?';
      params.push(emp_id);
    }
    if (from_time) {
      filters += ' AND TIME(login_time) >= ?';
      params.push(from_time);
    }
    if (to_time) {
      filters += ' AND TIME(login_time) <= ?';
      params.push(to_time);
    }

    const sql = `
      SELECT session_id, emp_id, emp_name, login_time, logout_time, duration_seconds
      FROM sessions
      ${filters}
      ORDER BY login_time DESC
      LIMIT 200
    `;

    const [rows] = await pool.query(sql, params);

    const events = [];
    rows.forEach(r => {
      const hasLogout = r.logout_time && r.logout_time !== '0000-00-00 00:00:00';
      events.push({
        sessionId: r.session_id,
        empId: r.emp_id,
        empName: r.emp_name,
        type: 'login',
        time: r.login_time
      });
      if (hasLogout) {
        events.push({
          sessionId: r.session_id,
          empId: r.emp_id,
          empName: r.emp_name,
          type: 'logout',
          time: r.logout_time
        });
      }
    });

    events.sort((a, b) => new Date(b.time) - new Date(a.time));

    res.json({ count: events.length, data: events.slice(0, 200) });
  } catch (err) {
    console.error('live feed error', err);
    res.status(500).json({ error: 'Failed to fetch live activity' });
  }
});

module.exports = router;
