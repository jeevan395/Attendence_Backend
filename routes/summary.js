const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

// Same IST "today" helper style as before, but formatted to match
// this table's text date format: DD-MM-YYYY
function getISTDateStringDMY() {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const ist = new Date(now.getTime() + istOffsetMs + now.getTimezoneOffset() * 60000);
  const dd = String(ist.getDate()).padStart(2, '0');
  const mm = String(ist.getMonth() + 1).padStart(2, '0');
  const yyyy = ist.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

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
  return `${year}-${pad(month)}-${pad(day)}T${pad(hh)}:${mm}:${ss}+05:30`;
}

function durationToSeconds(durationStr) {
  if (!durationStr) return 0;
  const parts = durationStr.split(':').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return 0;
  const [h, m, s] = parts;
  return h * 3600 + m * 60 + s;
}

function formatRow(row) {
  const logoutRaw = row['LOGOUT'];
  const isActive = !logoutRaw || logoutRaw.trim() === '';
  return {
    empId: row['EMP ID'],
    empName: row['EMP Name'],
    date: row['Date'].split('-').reverse().join('-'),
    firstLogin: buildIsoDateTime(row['Date'], row['LOGIN']),
    lastLogout: isActive ? null : buildIsoDateTime(row['Date'], row['LOGOUT']),
    totalSeconds: durationToSeconds(row['Duration']),
    active: isActive
  };
}

router.get('/', async (req, res) => {
  try {
    const scope = req.query.scope || 'today';
    const empId = req.query.emp_id;
    const { from, to } = req.query;
    let rows;

    if (scope === 'today') {
      const todayDMY = getISTDateStringDMY();
      let sql = 'SELECT * FROM emp_login_logout_all WHERE `Date` = ?';
      const params = [todayDMY];
      if (empId) {
        const ids = empId.split(',').map(s => s.trim()).filter(Boolean);
        sql += ` AND \`EMP ID\` IN (${ids.map(()=>'?').join(',')})`;
        params.push(...ids);
      }
      if (req.query.shop_id) {
        sql += ' AND `Shop ID` = ?';
        params.push(req.query.shop_id.toUpperCase());
      }
      const [result] = await pool.query(sql, params);
      rows = result;
    } else {
      let sql = 'SELECT * FROM emp_login_logout_all';
      const conditions = [];
      const params = [];
      if (empId) {
        const ids = empId.split(',').map(s => s.trim()).filter(Boolean);
        conditions.push(`\`EMP ID\` IN (${ids.map(()=>'?').join(',')})`);
        params.push(...ids);
      }
      if (req.query.shop_id) {
        conditions.push('`Shop ID` = ?');
        params.push(req.query.shop_id.toUpperCase());
      }
      if (from) {
        conditions.push('STR_TO_DATE(`Date`, "%d-%m-%Y") >= STR_TO_DATE(?, "%Y-%m-%d")');
        params.push(from);
      }
      if (to) {
        conditions.push('STR_TO_DATE(`Date`, "%d-%m-%Y") <= STR_TO_DATE(?, "%Y-%m-%d")');
        params.push(to);
      }
      if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
      const [result] = await pool.query(sql, params);
      rows = result;
    }

    const formatted = rows.map(formatRow);

    // Cross-check with sessions table for real-time active status
    const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const todayISO = istNow.toISOString().slice(0, 10);
    const [activeSessions] = await pool.query(
      'SELECT DISTINCT emp_id FROM sessions WHERE login_date = ? AND (logout_time IS NULL OR logout_time = "")',
      [todayISO]
    );
    const activeIds = new Set(activeSessions.map(r => r.emp_id));
    formatted.forEach(row => {
      if (row.date === todayISO && activeIds.has(row.empId)) {
        row.active = true;
        row.lastLogout = null;
      }
    });

    const minHours = req.query.min_hours ? parseFloat(req.query.min_hours) : null;
    const maxHours = req.query.max_hours ? parseFloat(req.query.max_hours) : null;

    let filtered = formatted;
    if (minHours !== null) {
      filtered = filtered.filter(r => (r.totalSeconds / 3600) >= minHours);
    }
    if (maxHours !== null) {
      filtered = filtered.filter(r => (r.totalSeconds / 3600) <= maxHours);
    }

    res.json({ data: filtered });
  } catch (err) {
    console.error('Error in /api/summary:', err);
    res.status(500).json({ error: 'Failed to fetch summary data' });
  }
});

module.exports = router;
