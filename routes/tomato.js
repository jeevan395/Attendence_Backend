// routes/tomato.js
const express = require("express");
const pool = require("../db/pool");
const { requireAdmin } = require("../auth");

const router = express.Router();
pool.query("UPDATE tomato_markets SET box_kg = 28, market_name = REPLACE(REPLACE(market_name,'30 kg','28 kg'),'30kg','28kg') WHERE market_name LIKE '%Tirupati%' OR market_name LIKE '%తిరుపతి%'").catch(function(e){console.error("tirupati fix:",e)});
let lastChange = Date.now();
router.get("/version", (req, res) => res.json({ v: lastChange }));
// Today's date in India (YYYY-MM-DD)
function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function isDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

// GET /api/tomato/today  (optional ?date=YYYY-MM-DD)
router.get("/today", async (req, res) => {
  try {
    const today = todayIST();
    let date = today;
    if (isDate(req.query.date) && req.query.date <= today) {
      date = req.query.date;
    }

    const [rows] = await pool.query(
      `SELECT m.market_id, m.market_name, m.box_kg,
        (SELECT p.price FROM tomato_prices p
          WHERE p.market_id = m.market_id AND p.price_date = ?) AS price,
        (SELECT p.price FROM tomato_prices p
          WHERE p.market_id = m.market_id AND p.price_date < ?
                    ORDER BY p.price_date DESC LIMIT 1) AS prev_price,
        (SELECT p.updated_at FROM tomato_prices p
          WHERE p.market_id = m.market_id AND p.price_date = ?) AS updated_at
       FROM tomato_markets m
       WHERE m.is_active = 1
       ORDER BY m.sort_order, m.market_id`,
          [date, date, date]
    );

    res.json({ date, today, markets: rows });
  } catch (e) {
    console.error("tomato today error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /api/tomato/history?ids=1,2&from=YYYY-MM-DD&to=YYYY-MM-DD
router.get("/history", async (req, res) => {
  try {
    const ids = String(req.query.ids || "")
      .split(",")
      .map((x) => parseInt(x, 10))
      .filter((x) => Number.isInteger(x) && x > 0)
      .slice(0, 20);

    const from = req.query.from;
    const to = req.query.to;

    if (!ids.length) return res.status(400).json({ error: "No markets selected" });
    if (!isDate(from) || !isDate(to)) {
      return res.status(400).json({ error: "Invalid dates" });
    }
    if (from > to) return res.status(400).json({ error: "From is after To" });

    const [rows] = await pool.query(
      `SELECT market_id,
              DATE_FORMAT(price_date, '%Y-%m-%d') AS date,
              price
       FROM tomato_prices
       WHERE market_id IN (?) AND price_date BETWEEN ? AND ?
       ORDER BY price_date`,
      [ids, from, to]
    );

    res.json({ from, to, rows });
  } catch (e) {
    console.error("tomato history error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /api/tomato/save  (admin only)
// body: { date: "YYYY-MM-DD", prices: { "1": 45, "2": 50 } }
router.post("/save", requireAdmin, async (req, res) => {
  try {
    const { date, prices } = req.body || {};

    if (!isDate(date)) return res.status(400).json({ error: "Invalid date" });
    if (date > todayIST()) {
      return res.status(400).json({ error: "Future dates are not allowed" });
    }
    if (!prices || typeof prices !== "object") {
      return res.status(400).json({ error: "No prices sent" });
    }

        const values = [];
    const clearIds = [];
    for (const [id, val] of Object.entries(prices)) {
      const marketId = parseInt(id, 10);
      if (!Number.isInteger(marketId) || marketId <= 0) continue;
      if (val === "" || val === null || val === undefined) { clearIds.push(marketId); continue; }
      const price = Number(val);
      if (!isFinite(price) || price <= 0 || price > 99999) {
        return res.status(400).json({ error: "Invalid price for market " + id });
      }
      values.push([marketId, date, price]);
    }

       if (clearIds.length) {
      await pool.query(
        "DELETE FROM tomato_prices WHERE price_date = ? AND market_id IN (?)",
        [date, clearIds]
      );
    }

    if (values.length) {
      await pool.query(
        `INSERT INTO tomato_prices (market_id, price_date, price)
         VALUES ?
                  ON DUPLICATE KEY UPDATE updated_at = IF(price <> VALUES(price), NOW(), updated_at), price = VALUES(price)`,
        [values]
      );
    }
lastChange = Date.now();
    res.json({ ok: true, saved: values.length, cleared: clearIds.length, date });
  } catch (e) {
    console.error("tomato save error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// ---- Visit tracking (all crops) ----
const CROP_LIST = ["tomato", "brinjal", "cucumber", "chilli", "onion", "ladyfinger"];
function cleanCrop(c) {
  c = String(c || "").toLowerCase();
  return CROP_LIST.indexOf(c) > -1 ? c : "tomato";
}

pool.query(`CREATE TABLE IF NOT EXISTS tomato_visits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  visitor_id VARCHAR(64) NOT NULL,
  user_id INT NULL,
  visit_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (visit_date), INDEX (visitor_id)
)`)
  .then(() => pool.query("ALTER TABLE tomato_visits ADD COLUMN crop VARCHAR(20) NOT NULL DEFAULT 'tomato'"))
  .catch((e) => {
    // "duplicate column" means it was already added: that is fine
    if (!/duplicate column/i.test(String(e && e.message))) console.error("visits table error:", e);
  });

async function userFromToken(req) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return null;
  const [rows] = await pool.query(
    "SELECT user_id FROM market_sessions WHERE token = ? AND expires_at > NOW()",
    [token]
  );
  return rows.length ? rows[0].user_id : null;
}

// Page opened = 1 visit (body: { visitorId, crop })
router.post("/visit", async (req, res) => {
  try {
    const b = req.body || {};
    const id = String(b.visitorId || "").slice(0, 64);
    if (!id) return res.status(400).json({ error: "No id" });
    const uid = await userFromToken(req);
    await pool.query(
      "INSERT INTO tomato_visits (visitor_id, user_id, visit_date, crop) VALUES (?, ?, ?, ?)",
      [id, uid, todayIST(), cleanCrop(b.crop)]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("visit error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// After login: attach the user to this browser's visits (all crops)
router.post("/identify", async (req, res) => {
  try {
    const id = String((req.body || {}).visitorId || "").slice(0, 64);
    const uid = await userFromToken(req);
    if (!id || !uid) return res.status(400).json({ error: "Bad request" });
    await pool.query(
      "UPDATE tomato_visits SET user_id = ? WHERE visitor_id = ? AND user_id IS NULL",
      [uid, id]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("identify error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// Numbers for the admin analytics page
// optional ?crop=all (default) or tomato / brinjal / cucumber / chilli / onion / ladyfinger
router.get("/visits", async (req, res) => {
  try {
    const today = todayIST();
    const FROM = {
      7: "DATE_SUB(?, INTERVAL 6 DAY)",
      30: "DATE_SUB(?, INTERVAL 29 DAY)",
      180: "DATE_FORMAT(DATE_SUB(?, INTERVAL 5 MONTH), '%Y-%m-01')",
      365: "DATE_FORMAT(DATE_SUB(?, INTERVAL 11 MONTH), '%Y-%m-01')",
      1095: "DATE_FORMAT(DATE_SUB(?, INTERVAL 35 MONTH), '%Y-%m-01')"
    };
    const n = FROM[parseInt(req.query.days, 10)] ? parseInt(req.query.days, 10) : 30;

    const wantCrop = String(req.query.crop || "all").toLowerCase();
    const one = CROP_LIST.indexOf(wantCrop) > -1;
    const cw = one ? " AND crop = ?" : "";
    const cp = one ? [wantCrop] : [];

    const [[all]] = await pool.query(
      `SELECT COUNT(*) AS total, COUNT(DISTINCT visitor_id) AS users,
              COUNT(DISTINCT user_id) AS loggedIn FROM tomato_visits WHERE 1=1${cw}`,
      cp
    );
    const [[t]] = await pool.query(
      `SELECT COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS users
       FROM tomato_visits WHERE visit_date = ?${cw}`, [today].concat(cp)
    );
    const okD = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
    const useR = okD(req.query.from) && okD(req.query.to) && req.query.from <= req.query.to;
    const [days] = await pool.query(
      useR
        ? `SELECT DATE_FORMAT(visit_date, '%Y-%m-%d') AS date, COUNT(*) AS visits
           FROM tomato_visits WHERE visit_date BETWEEN ? AND ?${cw}
           GROUP BY visit_date ORDER BY visit_date`
        : `SELECT DATE_FORMAT(visit_date, '%Y-%m-%d') AS date, COUNT(*) AS visits
           FROM tomato_visits
           WHERE visit_date >= ${FROM[n]} AND visit_date <= ?${cw}
           GROUP BY visit_date ORDER BY visit_date`,
      (useR ? [req.query.from, req.query.to] : [today, today]).concat(cp)
    );
    const [byCrop] = await pool.query(
      `SELECT crop, COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS users,
              COUNT(DISTINCT user_id) AS loggedIn
       FROM tomato_visits GROUP BY crop`
    );
    res.json({
      today, total: all.total, users: all.users, loggedIn: all.loggedIn,
      todayStats: { visits: t.visits, users: t.users }, days, byCrop
    });
  } catch (e) {
    console.error("visits stats error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
// ---- Comments ----
pool.query(`CREATE TABLE IF NOT EXISTS tomato_comments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  user_name VARCHAR(100) NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (created_at)
)`).catch((e) => console.error("comments table error:", e));

router.get("/comments", async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, user_name, comment, created_at FROM tomato_comments ORDER BY id DESC LIMIT 100"
    );
    res.json({ rows });
  } catch (e) {
    console.error("comments list error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/comments", async (req, res) => {
  try {
    const uid = await userFromToken(req);
    if (!uid) return res.status(401).json({ error: "Please log in" });
    const b = req.body || {};
    const text = String(b.comment || "").trim().slice(0, 500);
    const name = String(b.name || "User").trim().slice(0, 60) || "User";
    if (!text) return res.status(400).json({ error: "Write something first" });
    await pool.query(
      "INSERT INTO tomato_comments (user_id, user_name, comment) VALUES (?, ?, ?)",
      [uid, name, text]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("comment post error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/comments/delete", requireAdmin, async (req, res) => {
  try {
    const id = parseInt((req.body || {}).id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad id" });
    await pool.query("DELETE FROM tomato_comments WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (e) {
    console.error("comment delete error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
module.exports = router;
