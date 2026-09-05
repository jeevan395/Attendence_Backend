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

router.post('/login', async (req, res) => {
  try {
    const { emp_id, emp_name } = req.body;
    if (!emp_id || !emp_name) {
      return res.status(400).json({ error: 'emp_id and emp_name are required' });
    }
    await pool.query(
      `INSERT INTO sessions (emp_id, emp_name, login_date, login_time, source_file)
       VALUES (?, ?, ?, NOW(), 'manual_test')`,
      [emp_id, emp_name, getISTDateString()]
    );
    res.json({ ok: true, message: 'Login recorded' });
  } catch (err) {
    console.error('test login error', err);
    res.status(500).json({ error: 'Failed to record login' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const { emp_id } = req.body;
    if (!emp_id) {
      return res.status(400).json({ error: 'emp_id is required' });
    }
    const [rows] = await pool.query(
      `SELECT session_id, login_time FROM sessions
       WHERE emp_id = ? AND (logout_time IS NULL OR logout_time = '0000-00-00 00:00:00')
       ORDER BY session_id DESC LIMIT 1`,
      [emp_id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'No active session found for this employee' });
    }
    const session = rows[0];
    await pool.query(
      `UPDATE sessions
       SET logout_time = NOW(), duration_seconds = TIMESTAMPDIFF(SECOND, login_time, NOW())
       WHERE session_id = ?`,
      [session.session_id]
    );
    res.json({ ok: true, message: 'Logout recorded' });
  } catch (err) {
    console.error('test logout error', err);
    res.status(500).json({ error: 'Failed to record logout' });
  }
});

module.exports = router;
