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
    // 1. Find all stale employees still marked logged in
    const [staleEmployees] = await db.query(
      `SELECT emp_id FROM employees
       WHERE is_logged_in = 1
         AND (last_ping_at IS NULL OR last_ping_at < DATE_SUB(NOW(), INTERVAL ? MINUTE))`,
      [STALE_MINUTES]
    );

    for (const emp of staleEmployees) {
      // 2. Close their open session (same logic as manual logout)
      const [openSession] = await db.query(
        `SELECT session_id, login_time FROM sessions
         WHERE emp_id = ? AND logout_time IS NULL
         ORDER BY session_id DESC LIMIT 1`,
        [emp.emp_id]
      );

      if (openSession.length > 0) {
        const session = openSession[0];
        await db.query(
          `UPDATE sessions
           SET logout_time = NOW() + INTERVAL '5:30' HOUR_MINUTE,
               duration_seconds = TIMESTAMPDIFF(SECOND, login_time, NOW() + INTERVAL '5:30' HOUR_MINUTE),
               duration_display = SEC_TO_TIME(TIMESTAMPDIFF(SECOND, login_time, NOW() + INTERVAL '5:30' HOUR_MINUTE))
           WHERE session_id = ?`,
          [session.session_id]
        );
      }

      // 3. Update employees table
      await db.query(
        `UPDATE employees SET is_logged_in = 0, status = 'LOGOUT' WHERE emp_id = ?`,
        [emp.emp_id]
      );
    }
  } catch (err) {
    console.error('Heartbeat cleanup error:', err);
  }
}

setInterval(checkStaleLogins, CHECK_INTERVAL_MS);

module.exports = router;
