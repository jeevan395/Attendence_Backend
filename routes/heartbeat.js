// routes/heartbeat.js
// Employee sends a ping every 1 min while app is open.
// Server checks every 1 min: no ping for 5+ min while still logged in -> auto logout in DB.

const express = require('express');
const router = express.Router();
const db = require('../db/pool');

const STALE_MINUTES = 5;
const CHECK_INTERVAL_MS = 60 * 1000; // check every 1 min

// POST /api/heartbeat -> employee app calls this every 1 min while open
router.post('/', async (req, res) => {
  const { emp_id } = req.body;
  if (!emp_id) return res.status(400).json({ success: false, message: 'emp_id required' });

  await db.query(`UPDATE employees SET last_ping_at = NOW() WHERE emp_id = ?`, [emp_id]);
  res.json({ success: true });
});

// Background job: auto-logout anyone stale
async function checkStaleLogins() {
  try {
    await db.query(
      `UPDATE employees
       SET is_logged_in = 0, status = 'LOGOUT'
       WHERE is_logged_in = 1
         AND (last_ping_at IS NULL OR last_ping_at < DATE_SUB(NOW(), INTERVAL ? MINUTE))`,
      [STALE_MINUTES]
    );
  } catch (err) {
    console.error('Heartbeat cleanup error:', err);
  }
}

setInterval(checkStaleLogins, CHECK_INTERVAL_MS);

module.exports = router;
