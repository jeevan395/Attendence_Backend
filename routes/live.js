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

function toIstIso(dbTime) {
  if (!dbTime) return null;
  const d = new Date(dbTime);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${y}-${mo}-${da}T${h}:${mi}:${s}+05:30`;
}

router.get('/', async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();

    const { emp_id, from_time, to_time, from, to } = req.query;
    const params = [];
    let filters;

    // NEW: if from/to (dates) are given, use a date RANGE instead of today-only.
    // If neither is given, behavior is unchanged: today only.
    if (from || to) {
      filters = 'WHERE shop_id = ?';
      params.push(shopId);
      if (from) {
        filters += ' AND login_date >= ?';
        params.push(from);
      }
      if (to) {
        filters += ' AND login_date <= ?';
        params.push(to);
      }
    } else {
      filters = 'WHERE login_date = ? AND shop_id = ?';
      params.push(getISTDateString(), shopId);
    }

        if (emp_id && emp_id !== 'all') {
      const ids = emp_id.split(',').map(s => s.trim()).filter(Boolean);
      filters += ` AND emp_id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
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
      SELECT session_id, emp_id, emp_name, login_time, logout_time, duration_seconds, source_file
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
        time: toIstIso(r.login_time),
        sourceFile: r.source_file
      });
      if (hasLogout) {
        events.push({
          sessionId: r.session_id,
          empId: r.emp_id,
          empName: r.emp_name,
          type: 'logout',
          time: toIstIso(r.logout_time),
          durationSeconds: r.duration_seconds,
          sourceFile: r.source_file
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
