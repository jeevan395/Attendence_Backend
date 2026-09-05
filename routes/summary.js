const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

// Same IST "today" helper style as before, but formatted to match
// this table's text date format: DD-MM-YYYY
function getISTDateStringDMY() {
  const now = new Date();
  // Shift to IST (UTC+5:30)
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const ist = new Date(now.getTime() + istOffsetMs + now.getTimezoneOffset() * 60000);
  const dd = String(ist.getDate()).padStart(2, '0');
  const mm = String(ist.getMonth() + 1).padStart(2, '0');
  const yyyy = ist.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

// Convert "05-09-2026" + "01:42:12 AM" into a full ISO datetime string
function buildIsoDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;

  const [day, month, year] = dateStr.split('-').map(Number);

  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;

  let [, hh, mm, ss, ampm] = match;
  hh = parseInt(hh, 10);
  if (ampm.toUpperCase() === 'PM' && hh !== 12) hh += 12;
  if (ampm.toUpperCase() === 'AM' && hh === 12) hh = 0;

  const pad = (n) => String(n).padStart(2, '0');
  // Build as IST offset ISO string
  return `${year}-${pad(month)}-${pad(day)}T${pad(hh)}:${mm}:${ss}+05:30`;
}

// Convert "00:07:29" into total seconds
function durationToSeconds(durationStr) {
  if (!durationStr) return 0;
  const parts = durationStr.split(':').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return 0;
  const [h, m, s] = parts;
  return h * 3600 + m * 60 + s;
}

// Convert one raw DB row into the shape the frontend expects
function formatRow(row) {
  const logoutRaw = row['LOGOUT'];
  const isActive = !logoutRaw || logoutRaw.trim() === '';

  return {
    empId: row['EMP ID'],
    empName: row['EMP Name'],
    date: row['Date'].split('-').reverse().join('-'), // converts 05-09-2026 → 2026-09-05
    firstLogin: buildIsoDateTime(row['Date'], row['LOGIN']),
    lastLogout: isActive ? null : buildIsoDateTime(row['Date'], row['LOGOUT']),
    totalSeconds: durationToSeconds(row['Duration']),
    active: isActive
  };
}

router.get('/', async (req, res) => {
  try {
    const scope = req.query.scope || 'today';

    let rows;
    if (scope === 'today') {
      const todayDMY = getISTDateStringDMY();
      const [result] = await pool.query(
        'SELECT * FROM emp_login_logout_all WHERE `Date` = ?',
        [todayDMY]
      );
      rows = result;
    } else {
      // scope === 'all'
      const [result] = await pool.query('SELECT * FROM emp_login_logout_all');
      rows = result;
    }

    const formatted = rows.map(formatRow);
    res.json({ data: formatted });
  } catch (err) {
    console.error('Error in /api/summary:', err);
    res.status(500).json({ error: 'Failed to fetch summary data' });
  }
});

module.exports = router;
