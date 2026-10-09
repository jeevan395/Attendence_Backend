// routes/tomato.js
const express = require("express");
const pool = require("../db/pool");
const { requireAdmin } = require("../auth");

const router = express.Router();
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

module.exports = router;
