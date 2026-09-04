const pool = require('../db/pool');

// In-memory snapshot: session_id -> logout_time (or null)
// Used to detect what changed since the last poll, since the sessions
// table has no updated_at column to diff against directly.
let lastSnapshot = new Map();
const POLL_INTERVAL_MS = 4000;

function isLogoutEmpty(logoutTime) {
  return !logoutTime || logoutTime === '0000-00-00 00:00:00';
}

async function pollOnce(io) {
  try {
    const [rows] = await pool.query(
      `SELECT session_id, emp_id, emp_name, login_time, logout_time, duration_seconds
       FROM sessions
       WHERE login_date = CURDATE()
       ORDER BY session_id DESC
       LIMIT 500`
    );

    const currentSnapshot = new Map();

    rows.forEach(r => {
      const logoutKey = isLogoutEmpty(r.logout_time) ? null : String(r.logout_time);
      currentSnapshot.set(r.session_id, logoutKey);

      const prev = lastSnapshot.get(r.session_id);

      if (prev === undefined) {
        // Brand new session row -> employee just logged in
        io.emit('session:login', {
          sessionId: r.session_id,
          empId: r.emp_id,
          empName: r.emp_name,
          time: r.login_time
        });
      } else if (prev === null && logoutKey !== null) {
        // Same session, logout_time just got filled in -> employee logged out
        io.emit('session:logout', {
          sessionId: r.session_id,
          empId: r.emp_id,
          empName: r.emp_name,
          time: r.logout_time,
          durationSeconds: r.duration_seconds
        });
      }
    });

    lastSnapshot = currentSnapshot;
  } catch (err) {
    console.error('watcher poll error', err);
  }
}

function startWatcher(io) {
  // Prime the snapshot once before emitting anything, so we don't
  // fire "login" events for every existing row on server startup.
  pool.query(
    `SELECT session_id, logout_time FROM sessions WHERE login_date = CURDATE()`
  ).then(([rows]) => {
    rows.forEach(r => {
      lastSnapshot.set(r.session_id, isLogoutEmpty(r.logout_time) ? null : String(r.logout_time));
    });
    console.log(`Watcher primed with ${rows.length} existing sessions for today`);
    setInterval(() => pollOnce(io), POLL_INTERVAL_MS);
  }).catch(err => {
    console.error('watcher prime error', err);
    setInterval(() => pollOnce(io), POLL_INTERVAL_MS);
  });
}

module.exports = { startWatcher };
