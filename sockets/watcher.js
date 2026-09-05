const pool = require('../db/pool');
let lastSnapshot = new Map();
const POLL_INTERVAL_MS = 4000;
let lastSaleId = null;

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
        io.emit('session:login', {
          sessionId: r.session_id,
          empId: r.emp_id,
          empName: r.emp_name,
          time: r.login_time
        });
      } else if (prev === null && logoutKey !== null) {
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

async function pollSalesOnce(io) {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM sales ORDER BY created_at DESC LIMIT 20`
    );
    if (rows.length === 0) return;

    const newestId = rows[0].id || rows[0].created_at;

    if (lastSaleId === null) {
      lastSaleId = newestId;
      return;
    }

    if (newestId !== lastSaleId) {
      const newRows = [];
      for (const r of rows) {
        const rId = r.id || r.created_at;
        if (rId === lastSaleId) break;
        newRows.push(r);
      }
      newRows.reverse().forEach(r => {
        io.emit('sale:new', r);
      });
      lastSaleId = newestId;
    }
  } catch (err) {
    console.error('sales watcher poll error', err);
  }
}

function startWatcher(io) {
  pool.query(
    `SELECT session_id, logout_time FROM sessions WHERE login_date = CURDATE()`
  ).then(([rows]) => {
    rows.forEach(r => {
      lastSnapshot.set(r.session_id, isLogoutEmpty(r.logout_time) ? null : String(r.logout_time));
    });
    console.log(`Watcher primed with ${rows.length} existing sessions for today`);
    setInterval(() => pollOnce(io), POLL_INTERVAL_MS);
    setInterval(() => pollSalesOnce(io), POLL_INTERVAL_MS);
  }).catch(err => {
    console.error('watcher prime error', err);
    setInterval(() => pollOnce(io), POLL_INTERVAL_MS);
    setInterval(() => pollSalesOnce(io), POLL_INTERVAL_MS);
  });
}

module.exports = { startWatcher };
