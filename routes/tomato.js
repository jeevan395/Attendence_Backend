// routes/tomato.js
const express = require("express");
const pool = require("../db/pool");
const { requireAdmin } = require("../auth");

const router = express.Router();
pool.query(`CREATE TABLE IF NOT EXISTS tomato_video_links (
  market_id INT NOT NULL, link_date DATE NOT NULL, url VARCHAR(500) NOT NULL,
  PRIMARY KEY (market_id, link_date))`).catch(e => console.error("video links table:", e));
pool.query(`CREATE TABLE IF NOT EXISTS tomato_video_clicks (
  id INT AUTO_INCREMENT PRIMARY KEY, market_id INT NOT NULL, click_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX (click_date))`).catch(e => console.error("video clicks table:", e));
pool.query("UPDATE tomato_markets SET box_kg = 28, market_name = REPLACE(REPLACE(market_name,'30 kg','28 kg'),'30kg','28kg') WHERE market_name LIKE '%Tirupati%' OR market_name LIKE '%తిరుపతి%'").catch(function(e){console.error("tirupati fix:",e)});
pool.query("INSERT INTO tomato_markets (market_id, market_name, box_kg, is_active, sort_order) SELECT MAX(market_id)+1, 'వేలూరు', 27, 1, MAX(sort_order)+1 FROM tomato_markets HAVING SUM(market_name = 'వేలూరు') = 0").catch(function(e){console.error("vellore add:",e)});
["low_price", "mid_price", "top_range"].forEach(c => pool.query("ALTER TABLE tomato_prices ADD COLUMN IF NOT EXISTS " + c + " VARCHAR(20)").catch(e => console.error("price cols:", e)));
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
          WHERE p.market_id = m.market_id AND p.price_date = DATE_SUB(?, INTERVAL 1 DAY)) AS prev_price,
        (SELECT p.updated_at FROM tomato_prices p
          WHERE p.market_id = m.market_id AND p.price_date = ?) AS updated_at,
        (SELECT v.url FROM tomato_video_links v
          WHERE v.market_id = m.market_id AND v.link_date = ?) AS video_url
       FROM tomato_markets m
       WHERE m.is_active = 1
       ORDER BY m.sort_order, m.market_id`,
          [date, date, date, date]
    );

      const [more] = await pool.query("SELECT market_id, low_price, mid_price, top_range FROM tomato_prices WHERE price_date = ?", [date]);
    rows.forEach(r => { const x = more.find(y => y.market_id === r.market_id) || {}; r.low = x.low_price || ""; r.mid = x.mid_price || ""; r.topr = x.top_range || ""; });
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
        const links = (req.body || {}).links;
    if (links && typeof links === "object") {
      const lv = [], lc = [];
      for (const [id, val] of Object.entries(links)) {
        const marketId = parseInt(id, 10);
        if (!Number.isInteger(marketId) || marketId <= 0) continue;
        const u = String(val || "").trim();
        if (!u) { lc.push(marketId); continue; }
        if (u.length > 500 || !/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(u)) {
          return res.status(400).json({ error: "Invalid YouTube link for market " + id });
        }
        lv.push([marketId, date, u]);
      }
      if (lc.length) await pool.query("DELETE FROM tomato_video_links WHERE link_date = ? AND market_id IN (?)", [date, lc]);
      if (lv.length) await pool.query("INSERT INTO tomato_video_links (market_id, link_date, url) VALUES ? ON DUPLICATE KEY UPDATE url = VALUES(url)", [lv]);
    }
lastChange = Date.now();
    for (const [id, x] of Object.entries(req.body.details || {})) {
          await pool.query("UPDATE tomato_prices SET low_price = ?, mid_price = ?, top_range = ? WHERE market_id = ? AND price_date = ?",
        [String(x.low || "").slice(0, 20), String(x.mid || "").slice(0, 20), String(x.top || "").slice(0, 20), parseInt(id, 10) || 0, date]);
    }
    res.json({ ok: true, saved: values.length, cleared: clearIds.length, date });
  } catch (e) {
    console.error("tomato save error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
const https = require("https");
function getJSON(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "Mozilla/5.0" } }, (r) => {
      let d = "";
      r.on("data", (c) => (d += c));
      r.on("end", () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error("HTTP " + r.statusCode + ": " + d.slice(0, 80))); } });
    }).on("error", reject);
  });
}
router.get("/video-title", async (req, res) => {
  const u = String(req.query.url || "").trim();
  if (u.length > 500 || !/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(u)) return res.json({ title: "" });
  const tries = [
    "https://www.youtube.com/oembed?format=json&url=",
    "https://noembed.com/embed?url="
  ];
  for (const base of tries) {
    try {
      const j = await getJSON(base + encodeURIComponent(u));
      if (j && j.title) return res.json({ title: String(j.title) });
    } catch (e) {
      console.error("video-title failed:", base, e.message);
    }
  }
  res.json({ title: "" });
});
router.post("/video-click", async (req, res) => {
  try {
    const id = parseInt((req.body || {}).marketId, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Bad id" });
    await pool.query("INSERT INTO tomato_video_clicks (market_id, click_date) VALUES (?, ?)", [id, todayIST()]);
    res.json({ ok: true });
  } catch (e) {
    console.error("video click error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
// ---- Visit tracking (all crops) ----
const CROP_LIST = ["tomato", "brinjal", "cucumber", "chilli", "onion", "ladyfinger", "potato", "carrot", "cabbage", "corn", "banana"];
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

        const okD = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
    const useR = okD(req.query.from) && okD(req.query.to) && req.query.from <= req.query.to;
    const dw = useR ? " AND visit_date BETWEEN ? AND ?" : "";
    const dp = useR ? [req.query.from, req.query.to] : [];
    const cd = useR ? " WHERE COALESCE(day, DATE(created_at)) BETWEEN ? AND ?" : "";

    const [[all]] = await pool.query(
      `SELECT COUNT(*) AS total, COUNT(DISTINCT visitor_id) AS users,
              COUNT(DISTINCT user_id) AS loggedIn FROM tomato_visits WHERE 1=1${cw}${dw}`,
      cp.concat(dp)
    );
    const [[t]] = await pool.query(
      `SELECT COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS users
       FROM tomato_visits WHERE visit_date = ?${cw}`, [today].concat(cp)
    );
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
       FROM tomato_visits WHERE 1=1${dw} GROUP BY crop`, dp
    );
    const [lk] = await pool.query(`SELECT crop, COUNT(*) AS n FROM crop_likes${cd} GROUP BY crop`, dp);
    const [cm] = await pool.query(`SELECT crop, COUNT(*) AS n FROM tomato_comments${cd} GROUP BY crop`, dp);
    const [sh] = await pool.query(`SELECT crop, COUNT(*) AS n FROM crop_shares${cd} GROUP BY crop`, dp);
    const add = (rows, k) => rows.forEach(r => {
      let x = byCrop.find(b => b.crop === r.crop);
      if (!x) { x = { crop: r.crop, visits: 0, users: 0, loggedIn: 0 }; byCrop.push(x); }
      x[k] = Number(r.n) || 0;
    });
    add(lk, "likes"); add(cm, "comments"); add(sh, "shares");
        const [[vc]] = await pool.query(
      `SELECT COUNT(*) AS n FROM tomato_video_clicks${useR ? " WHERE click_date BETWEEN ? AND ?" : ""}`, dp);
    let tmx = byCrop.find(b => b.crop === "tomato");
    if (!tmx) { tmx = { crop: "tomato", visits: 0, users: 0, loggedIn: 0 }; byCrop.push(tmx); }
    tmx.videoClicks = Number(vc.n) || 0;
    res.json({
      today, total: all.total, users: all.users, loggedIn: all.loggedIn,
      todayStats: { visits: t.visits, users: t.users }, days, byCrop
    });
  } catch (e) {
    console.error("visits stats error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// ---- Likes / Comments / Shares (every crop page, each crop separate) ----
function logSetup(e) {
  if (!/duplicate column/i.test(String(e && e.message))) console.error("social setup error:", e && e.message);
}

(async function setupSocial() {
  await pool.query(`CREATE TABLE IF NOT EXISTS tomato_comments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    user_name VARCHAR(100) NOT NULL,
    comment TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX (created_at)
  )`).catch(logSetup);
  // old comments table needs: crop and day columns
  await pool.query("ALTER TABLE tomato_comments ADD COLUMN crop VARCHAR(20) NOT NULL DEFAULT 'tomato'").catch(logSetup);
  await pool.query("ALTER TABLE tomato_comments ADD COLUMN day DATE NULL").catch(logSetup);
  await pool.query("ALTER TABLE tomato_comments MODIFY user_id INT NULL").catch(logSetup);

  await pool.query(`CREATE TABLE IF NOT EXISTS crop_likes (
    crop VARCHAR(20) NOT NULL,
    visitor_id VARCHAR(64) NOT NULL,
    day DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (crop, visitor_id)
  )`).catch(logSetup);

  await pool.query(`CREATE TABLE IF NOT EXISTS crop_shares (
    id INT AUTO_INCREMENT PRIMARY KEY,
    crop VARCHAR(20) NOT NULL,
    user_id INT NOT NULL,
    day DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX (crop), INDEX (day)
  )`).catch(logSetup);
})();

// Which crop to filter on: one crop, or "all" (admin)
function cropFilter(q) {
  const want = String(q.crop || "tomato").toLowerCase();
  if (want === "all") return null;
  return cleanCrop(want);
}

// GET /api/tomato/social?crop=brinjal&visitorId=xxx  -> like count, liked or not, comment count, share count
router.get("/social", async (req, res) => {
  try {
    const crop = cleanCrop(req.query.crop);
    const vid = String(req.query.visitorId || "").slice(0, 64);
    const today = todayIST();
    const [[l]] = await pool.query("SELECT COUNT(*) AS n FROM crop_likes WHERE crop = ? AND day = ?", [crop, today]);
    const [[c]] = await pool.query("SELECT COUNT(*) AS n FROM tomato_comments WHERE crop = ?", [crop]);
    const [[s]] = await pool.query("SELECT COUNT(*) AS n FROM crop_shares WHERE crop = ?", [crop]);
    let liked = false;
    if (vid) {
      const [r] = await pool.query("SELECT 1 FROM crop_likes WHERE crop = ? AND visitor_id = ? AND day = ? LIMIT 1", [crop, vid, today]);
      liked = r.length > 0;
    }
    res.json({ crop, likes: l.n, liked, comments: c.n, shares: s.n });
  } catch (e) {
    console.error("social error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
router.post("/like", async (req, res) => {
  try {
    const b = req.body || {};
    const crop = cleanCrop(b.crop);
    const vid = String(b.visitorId || "").slice(0, 64);
    if (!vid) return res.status(400).json({ error: "No id" });
    const today = todayIST();
    const [r] = await pool.query("SELECT 1 FROM crop_likes WHERE crop = ? AND visitor_id = ? AND day = ? LIMIT 1", [crop, vid, today]);
    let liked;
    if (r.length) {
      await pool.query("DELETE FROM crop_likes WHERE crop = ? AND visitor_id = ?", [crop, vid]);
      liked = false;
    } else {
      const [o] = await pool.query("SELECT 1 FROM crop_likes WHERE crop = ? AND visitor_id = ? LIMIT 1", [crop, vid]);
      if (o.length) {
        await pool.query("UPDATE crop_likes SET day = ? WHERE crop = ? AND visitor_id = ?", [today, crop, vid]);
      } else {
        await pool.query("INSERT IGNORE INTO crop_likes (crop, visitor_id, day) VALUES (?, ?, ?)", [crop, vid, today]);
      }
      liked = true;
    }
    const [[l]] = await pool.query("SELECT COUNT(*) AS n FROM crop_likes WHERE crop = ? AND day = ?", [crop, today]);
    res.json({ ok: true, liked, likes: l.n });
  } catch (e) {
    console.error("like error:", e);
    res.status(500).json({ error: "Server error" });
  }
});router.post("/share", async (req, res) => {
  try {
    const uid = await userFromToken(req);
    if (!uid) return res.status(401).json({ error: "Please log in" });
    const crop = cleanCrop((req.body || {}).crop);
    await pool.query("INSERT INTO crop_shares (crop, user_id, day) VALUES (?, ?, ?)", [crop, uid, todayIST()]);
    const [[s]] = await pool.query("SELECT COUNT(*) AS n FROM crop_shares WHERE crop = ?", [crop]);
    res.json({ ok: true, shares: s.n });
  } catch (e) {
    console.error("share error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /api/tomato/comments?crop=brinjal   (crop=all gives every crop, for the admin page)
router.get("/comments", async (req, res) => {
  try {
    const crop = cropFilter(req.query);
    const [rows] = crop
      ? await pool.query(
          "SELECT id, crop, user_name, comment, created_at FROM tomato_comments WHERE crop = ? ORDER BY id DESC LIMIT 100",
          [crop]
        )
      : await pool.query(
          "SELECT id, crop, user_name, comment, created_at FROM tomato_comments ORDER BY id DESC LIMIT 200"
        );
    res.json({ rows });
  } catch (e) {
    console.error("comments list error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /api/tomato/comments  body: { crop, comment, name, visitorId }  (no login, no time limit)
router.post("/comments", async (req, res) => {
  try {
    const uid = await userFromToken(req);

    const b = req.body || {};
    const crop = cleanCrop(b.crop);
    const text = String(b.comment || "").trim().slice(0, 500);
    if (!text) return res.status(400).json({ error: "Write something first" });
    const name = uid ? (String(b.name || "User").trim().slice(0, 60) || "User") : "Guest";
    await pool.query(
      "INSERT INTO tomato_comments (user_id, user_name, comment, crop, day) VALUES (?, ?, ?, ?, ?)",
      [uid, name, text, crop, todayIST()]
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

// GET /api/tomato/social-stats?from=YYYY-MM-DD&to=YYYY-MM-DD&crop=all   (for the admin analytics page)
router.get("/social-stats", async (req, res) => {
  try {
    const today = todayIST();
    const from = isDate(req.query.from) ? req.query.from : today;
    const to = isDate(req.query.to) ? req.query.to : today;
    const crop = cropFilter({ crop: req.query.crop || "all" });
    const cw = crop ? " AND crop = ?" : "";
    const cp = crop ? [crop] : [];

    async function count(table) {
      const [rows] = await pool.query(
        `SELECT crop, DATE_FORMAT(d, '%Y-%m-%d') AS date, COUNT(*) AS n FROM (
           SELECT crop, COALESCE(day, DATE(created_at)) AS d FROM ${table}
         ) t WHERE d BETWEEN ? AND ?${cw} GROUP BY crop, d`,
        [from, to].concat(cp)
      );
      return rows;
    }

    const parts = { likes: await count("crop_likes"), comments: await count("tomato_comments"), shares: await count("crop_shares") };

    const dayMap = {}, cropMap = {};
    const totals = { likes: 0, comments: 0, shares: 0 };
    const todayStats = { likes: 0, comments: 0, shares: 0 };
    Object.keys(parts).forEach((k) => {
      parts[k].forEach((r) => {
        const n = Number(r.n) || 0;
        (dayMap[r.date] = dayMap[r.date] || { date: r.date, likes: 0, comments: 0, shares: 0 })[k] += n;
        (cropMap[r.crop] = cropMap[r.crop] || { crop: r.crop, likes: 0, comments: 0, shares: 0 })[k] += n;
        totals[k] += n;
        if (r.date === today) todayStats[k] += n;
      });
    });

    const days = Object.keys(dayMap).sort().map((d) => dayMap[d]);
    const byCrop = CROP_LIST.map((c) => cropMap[c] || { crop: c, likes: 0, comments: 0, shares: 0 });

    res.json({ from, to, today, totals, todayStats, days, byCrop });
  } catch (e) {
    console.error("social stats error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
function titleDate(t) {
  const s = String(t || "");
  const iso = (y, mo, d) => (String(y).length === 2 ? "20" + y : y) + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  let m = s.match(/(?<!\d)(\d{1,2})\s*[-\/.]\s*(\d{1,2})\s*[-\/.]\s*(\d{4}|\d{2})(?!\d)/);
  if (m) return iso(m[3], m[2], m[1]);
  const mon = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  const day = "(\\d{1,2})(?:st|nd|rd|th)?";
  const num = x => "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(x.toLowerCase()) / 3 + 1;
  m = s.match(new RegExp("\\b" + mon + "\\s*" + day + "[\\s,]+(\\d{4})", "i"));
  if (m) return iso(m[3], num(m[1]), m[2]);
  m = s.match(new RegExp("(?<!\\d)" + day + "[\\s-]*" + mon + "[\\s,-]*(\\d{4})", "i"));
  return m ? iso(m[3], num(m[2]), m[1]) : "";
}
router.post("/read-video", requireAdmin, async (req, res) => {
  try {
    const m = String(req.body.url || "").match(/(?:youtu\.be\/|v=|shorts\/|live\/)([\w-]{11})/);
    if (!m) return res.status(400).json({ error: "Wrong YouTube link" });
    const [list] = await pool.query("SELECT market_id, market_name, box_kg FROM tomato_markets WHERE is_active = 1");
        const ask = "Find the tomato box prices of every market in this video. Take market names and date from what is spoken or shown inside the video, not the title. Do not guess; use null. Include a market only if its own price is clearly said or shown for it; never copy one market price to another, and skip markets that are only mentioned by name. Today is " + todayIST() + ". My markets: " +
      list.map(x => x.market_id + "=" + x.market_name + " (" + x.box_kg + " kg)").join(", ") +
       '. Set id to the matching market id (use box weight if a market is listed twice), or null if it is not in my list. Videos may name many grades. Put them like this: low = small and third quality prices; medium = second quality or average prices; top = first or top quality and super top prices, and the highest price said for that market (super top included) must be the upper end of top. For each give the full range, like "10-50", or one number if only one is said. Reply only as a JSON array: [{"id":0,"market":"","date":"YYYY-MM-DD","low":"","medium":"","top":""}]';
let r, d;
for (const model of ["gemini-3.8-flash", "gemini-3.5-flash-lite"]) {
  try {
    r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ file_data: { file_uri: "https://www.youtube.com/watch?v=" + m[1] } }, { text: ask }] }],
        generationConfig: { responseMimeType: "application/json" }
      }),
      signal: AbortSignal.timeout(90000)
    });
    d = await r.json();
  } catch (e) {
    if (e.name === "TimeoutError") return res.status(422).json({ error: "Reading took too long. Try again or type the price." });
    throw e;
  }
  if (r.ok) break;
}
d = await r.json(); if (r.ok) break; }
    if (!r.ok) return res.status(502).json({ error: (d.error && d.error.message) || "Gemini error" });
       const info = await fetch("https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=" + m[1]).then(x => x.json()).catch(() => ({}));
    res.json({ today: todayIST(), titleDate: titleDate(info.title), markets: JSON.parse(d.candidates[0].content.parts.map(p => p.text || "").join("")) });
  } catch (e) {
    console.error("read video:", e);
    res.status(500).json({ error: "Could not read video" });
  }
});

module.exports = router;
