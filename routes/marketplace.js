const express = require("express");
const crypto = require("crypto");
const { promisify } = require("util");
const router = express.Router();
const pool = require("../db/pool");

const scrypt = promisify(crypto.scrypt);
// Adds the signup_source column (safe to run every time)
pool.query("ALTER TABLE market_users ADD COLUMN signup_source VARCHAR(50) NULL").catch(() => {});

const webpush = require("web-push");
if (process.env.VAPID_PUBLIC && process.env.VAPID_PRIVATE) {
  webpush.setVapidDetails("mailto:admin@example.com", process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
}
pool.query(`CREATE TABLE IF NOT EXISTS push_subs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  endpoint TEXT NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_endpoint (endpoint_hash),
  KEY idx_user (user_id)
)`).catch(err => console.error("push_subs table error:", err));
let fcm = null;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const admin = require("firebase-admin");
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
    fcm = admin.messaging();
  }
} catch (e) { console.error("Firebase start failed", e.message); }
pool.query(`CREATE TABLE IF NOT EXISTS fcm_tokens (
  token VARCHAR(255) PRIMARY KEY,
  user_id INT NOT NULL
)`).catch(err => console.error("fcm_tokens table error:", err));

// ============================================================
// Customer login helpers
// ============================================================
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)).toString("hex");
  return `${salt}:${hash}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const test = await scrypt(password, salt, 64);
  const real = Buffer.from(hash, "hex");
  return test.length === real.length && crypto.timingSafeEqual(test, real);
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  await pool.query(`DELETE FROM market_sessions WHERE expires_at < NOW()`);
  await pool.query(
    `INSERT INTO market_sessions (token, user_id, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 3 DAY))`,
    [token, userId]
  );
  return token;
}

function fieldErr(res, status, field, message) {
  return res.status(status).json({ success: false, field, message });
}

function mobileError(mobile) {
  if (!mobile) return "Enter your mobile number";
  if (!/^[0-9]+$/.test(mobile)) return "Mobile number can only contain digits";
  if (mobile.length < 10) return `Only ${mobile.length} digits entered. It needs exactly 10.`;
  if (mobile.length > 10) return `${mobile.length} digits entered. Remove ${mobile.length - 10} to make it 10.`;
  return null;
}

// Blocks a route unless the request has a valid, unexpired login token
async function requireLogin(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return res.status(401).json({ error: "Login required" });

    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.mobile
       FROM market_sessions s
       JOIN market_users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > NOW()`,
      [token]
    );
    if (!rows.length) return res.status(401).json({ error: "Session expired" });

    req.user = rows[0];
    req.token = token;
    next();
  } catch (err) {
    console.error("requireLogin error:", err);
    res.status(500).json({ error: "Server error" });
  }
}

// ============================================================
// POST /api/marketplace/register
// ============================================================
router.post("/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const mobile = String(req.body.mobile || "").replace(/\s/g, "");
    const password = String(req.body.password || "");

    if (!name) return fieldErr(res, 400, "name", "Enter your name");
    const mErr = mobileError(mobile);
    if (mErr) return fieldErr(res, 400, "mobile", mErr);
    if (password.length < 6) return fieldErr(res, 400, "password", "Password needs at least 6 characters");

    const [dup] = await pool.query(`SELECT id FROM market_users WHERE mobile = ?`, [mobile]);
    if (dup.length) return fieldErr(res, 409, "mobile", "This number already has an account. Use Log in instead.");

        const source = String(req.body.source || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 50) || null;
    const [result] = await pool.query(
      `INSERT INTO market_users (name, mobile, password_hash, signup_source) VALUES (?, ?, ?, ?)`,
      [name, mobile, await hashPassword(password), source]
    );
    const token = await createSession(result.insertId);
    res.json({ success: true, token, name, days: 3 });
  } catch (err) {
    console.error("market register error:", err);
    if (err && err.code === "ER_DUP_ENTRY") {
      return fieldErr(res, 409, "mobile", "This number already has an account. Use Log in instead.");
    }
    res.status(500).json({ success: false, message: "Could not create account" });
  }
});

// ============================================================
// POST /api/marketplace/login
// ============================================================
router.post("/login", async (req, res) => {
  try {
    const mobile = String(req.body.mobile || "").replace(/\s/g, "");
    const password = String(req.body.password || "");

    const mErr = mobileError(mobile);
    if (mErr) return fieldErr(res, 400, "mobile", mErr);
    if (!password) return fieldErr(res, 400, "password", "Enter your password");

    const [rows] = await pool.query(
      `SELECT id, name, password_hash FROM market_users WHERE mobile = ?`,
      [mobile]
    );
    if (!rows.length) return fieldErr(res, 404, "mobile", "No account found for this number. Create an account first.");

    const ok = await verifyPassword(password, rows[0].password_hash);
    if (!ok) return fieldErr(res, 401, "password", "That password is not right. Try again.");

    const token = await createSession(rows[0].id);
    res.json({ success: true, token, name: rows[0].name, days: 3 });
  } catch (err) {
    console.error("market login error:", err);
    res.status(500).json({ success: false, message: "Could not log in" });
  }
});

// ============================================================
// GET /api/marketplace/me  -> is this token still valid?
// ============================================================
router.get("/me", requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS seconds_left
       FROM market_sessions WHERE token = ?`,
      [req.token]
    );
    res.json({
      success: true,
      name: req.user.name,
      mobile: req.user.mobile,
      secondsLeft: rows.length ? Number(rows[0].seconds_left) : 0
    });
  } catch (err) {
    console.error("market me error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// POST /api/marketplace/logout  -> deletes this device's token only
// ============================================================
router.post("/quick-register", async (req, res) => {
  try {
    const mobile = String(req.body.mobile || "").replace(/\s/g, "");
    const name = String(req.body.name || "").trim().slice(0, 60);
    if (!name) return fieldErr(res, 400, "name", "Enter your name");
    const mErr = mobileError(mobile);
    if (mErr) return fieldErr(res, 400, "mobile", mErr);
    const [dup] = await pool.query(`SELECT id FROM market_users WHERE mobile = ?`, [mobile]);
    if (dup.length) return fieldErr(res, 409, "mobile", "This number already has an account. Use Log in instead.");
    await pool.query(`INSERT INTO market_users (name, mobile, password_hash, signup_source) VALUES (?, ?, '', 'tomato')`, [name, mobile]);
    res.json({ success: true });
  } catch (err) {
    console.error("quick register error:", err);
    res.status(500).json({ success: false, message: "Could not create account" });
  }
});

router.post("/quick-login", async (req, res) => {
  try {
    const mobile = String(req.body.mobile || "").replace(/\s/g, "");
    const name = String(req.body.name || "").trim().slice(0, 60);
    const mErr = mobileError(mobile);
    if (mErr) return fieldErr(res, 400, "mobile", mErr);
    const [rows] = await pool.query(`SELECT id, name, password_hash FROM market_users WHERE mobile = ?`, [mobile]);
    let userId, userName;
    if (rows.length) {
      userId = rows[0].id; userName = rows[0].name;
      if (name && userName === "User") {
        await pool.query(`UPDATE market_users SET name = ? WHERE id = ?`, [name, userId]);
        userName = name;
      }
    } else {
      return fieldErr(res, 404, "mobile", "No account found for this number. Create an account first.");
      const [r] = await pool.query(`INSERT INTO market_users (name, mobile, password_hash, signup_source) VALUES (?, ?, '', 'tomato')`, [userName, mobile]);
      userId = r.insertId;
    }
    const token = await createSession(userId);
    res.json({ success: true, token, name: userName, days: 3 });
  } catch (err) {
    console.error("quick login error:", err);
    res.status(500).json({ success: false, message: "Could not continue" });
  }
});

router.post("/logout", requireLogin, async (req, res) => {
  try {
    await pool.query(`DELETE FROM market_sessions WHERE token = ?`, [req.token]);
    res.json({ success: true });
  } catch (err) {
    console.error("market logout error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// PUSH NOTIFICATIONS
// ============================================================
function requirePushKey(req, res, next) {
  const key = req.headers["x-push-key"] || "";
  if (!process.env.PUSH_ADMIN_KEY || key !== process.env.PUSH_ADMIN_KEY) {
    return res.status(401).json({ error: "Wrong key" });
  }
  next();
}

router.get("/push/key", (req, res) => {
  res.json({ key: process.env.VAPID_PUBLIC || "" });
});

router.post("/push/subscribe", requireLogin, async (req, res) => {
  try {
    const sub = req.body.subscription || {};
    const endpoint = String(sub.endpoint || "");
    const p256dh = sub.keys && sub.keys.p256dh;
    const auth = sub.keys && sub.keys.auth;
    if (!endpoint || !p256dh || !auth) return res.status(400).json({ error: "Bad subscription" });
    const hash = crypto.createHash("sha256").update(endpoint).digest("hex");
    await pool.query(
      `INSERT INTO push_subs (user_id, endpoint, endpoint_hash, p256dh, auth)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
      [req.user.id, endpoint, hash, p256dh, auth]
    );
    res.json({ success: true });
  } catch (err) {
    console.error("push subscribe error:", err);
    res.status(500).json({ error: "Could not save" });
  }
});

router.post("/push/app-token", requireLogin, async (req, res) => {
  try {
    const token = String(req.body.token || "");
    if (!token || token.length > 255) return res.status(400).json({ error: "Bad token" });
    if (req.body.remove) {
      await pool.query("DELETE FROM fcm_tokens WHERE token = ? AND user_id = ?", [token, req.user.id]);
    } else {
      await pool.query("INSERT INTO fcm_tokens (token, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)", [token, req.user.id]);
    }
    res.json({ success: true });
  } catch (err) {
    console.error("app token error:", err);
    res.status(500).json({ error: "Could not save" });
  }
});
/* app install count */
pool.query(`CREATE TABLE IF NOT EXISTS app_installs (
  id VARCHAR(64) PRIMARY KEY,
  first_seen DATE NOT NULL,
  last_seen DATE NOT NULL
)`).catch(err => console.error("app_installs table error:", err));
const TODAY = "DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 330 MINUTE))";

router.post("/app/ping", async (req, res) => {
  try {
    const id = String(req.body.id || "");
    if (!/^[a-z0-9]{10,64}$/.test(id)) return res.status(400).json({ error: "Bad id" });
    await pool.query(`INSERT INTO app_installs (id, first_seen, last_seen) VALUES (?, ${TODAY}, ${TODAY}) ON DUPLICATE KEY UPDATE last_seen = ${TODAY}`, [id]);
    res.json({ success: true });
  } catch (err) {
    console.error("app ping error:", err);
    res.status(500).json({ error: "Could not save" });
  }
});

router.get("/admin/app-stats", requirePushKey, async (req, res) => {
  try {
    const [[s]] = await pool.query(`SELECT COUNT(*) AS total, SUM(first_seen = ${TODAY}) AS new_today, SUM(last_seen = ${TODAY}) AS active_today FROM app_installs`);
    res.json(s);
  } catch (err) {
    console.error("app stats error:", err);
    res.status(500).json({ error: "Could not load" });
  }
});
/* tomato market notification */
pool.query(`CREATE TABLE IF NOT EXISTS notify_sent (
  market_id INT NOT NULL, price_date DATE NOT NULL, price DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (market_id, price_date)
)`).catch(err => console.error("notify_sent table error:", err));

const TE = { kalakada:"కలకడ", kolar:"కోలార్", madanapalle:"మదనపల్లి", chintamani:"చింతామణి", palamaner:"పలమనేరు", kalikiri:"కలికిరి", delhi:"ఢిల్లీ", vaddipalli:"వడ్డిపల్లి", anantapur:"అనంతపురం", "v. kota":"V. కోట", punganur:"పుంగనూరు", nashik:"నాసిక్", bagepalli:"బాగేపల్లి", tirupati:"తిరుపతి", koyambedu:"కోయంబేడు", vellore:"వేలూరు" };
const teName = n => {
  const c = String(n).replace(/\s*\(?\d+\s*kg(\s*box)?\)?/i, "").trim();
  return TE[c.toLowerCase()] || c;
};
const todayIN = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

async function todayMarkets() {
  const d = todayIN();
  const [rows] = await pool.query(`SELECT m.market_id, m.market_name, p.price, s.price AS sent_price
    FROM tomato_markets m
    JOIN tomato_prices p ON p.market_id = m.market_id AND p.price_date = ?
    LEFT JOIN notify_sent s ON s.market_id = m.market_id AND s.price_date = p.price_date
    WHERE m.is_active = 1 ORDER BY m.sort_order, m.market_id`, [d]);
  return rows.map(r => ({
    id: r.market_id,
    name: teName(r.market_name),
    price: r.price,
    settlement: /settlement|సెటిల్/i.test(r.market_name),
    isNew: r.sent_price === null || Number(r.sent_price) !== Number(r.price)
  }));
}

async function pushToUsers(title, message, source, url) {
  let where = "", params = [];
  if (source === "unknown") where = " WHERE u.signup_source IS NULL";
  else if (source !== "all") { where = " WHERE u.signup_source = ?"; params = [source]; }
  const [subs] = await pool.query("SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subs p JOIN market_users u ON u.id = p.user_id" + where, params);
  const [apps] = await pool.query("SELECT f.token FROM fcm_tokens f JOIN market_users u ON u.id = f.user_id" + where, params);
  let sent = 0;
  const payload = JSON.stringify({ title, body: message, url });
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await pool.query("DELETE FROM push_subs WHERE id = ?", [s.id]);
    }
  }));
  if (fcm) await Promise.all(apps.map(async a => {
    try {
      await fcm.send({ token: a.token, notification: { title, body: message }, data: { url }, android: { priority: "high" } });
      sent++;
    } catch (e) {
      if (e.code === "messaging/registration-token-not-registered") await pool.query("DELETE FROM fcm_tokens WHERE token = ?", [a.token]);
    }
  }));
  return { sent, total: subs.length + apps.length };
}

router.get("/admin/push/tomato", requirePushKey, async (req, res) => {
  try {
    res.json({ markets: await todayMarkets() });
  } catch (err) {
    console.error("tomato notify list error:", err);
    res.status(500).json({ error: "Could not load markets" });
  }
});

router.post("/admin/push/tomato", requirePushKey, async (req, res) => {
  try {
    const source = String(req.body.source || "all");
    let title = "All tomato market prices have been updated";
    let message = "Tap to see the details";
    let picked = [];
    const all = !!req.body.all;
    const markets = await todayMarkets();
    if (all) {
      picked = markets;
    } else {
      const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number);
      picked = markets.filter(m => ids.includes(m.id));
      if (!picked.length) return res.status(400).json({ error: "Tick at least one market" });
      const names = picked.filter(m => !m.settlement).map(m => "• " + m.name);
      const lines = picked.some(m => m.settlement) ? ["🔶 Settlement rate updated"] : [];
      for (let i = 0; i < Math.min(names.length, 10); i += 2) lines.push(names.slice(i, i + 2).join("     "));
      if (names.length > 10) lines.push("+ " + (names.length - 10) + " more");
      title = "Tomato prices updated";
      message = lines.join("\n");
    }
    const result = await pushToUsers(title, message, source, "/tomato-prices.html");
    if (result.sent && picked.length) {
      await pool.query("INSERT INTO notify_sent (market_id, price_date, price) VALUES ? ON DUPLICATE KEY UPDATE price = VALUES(price)",
        [picked.map(m => [m.id, todayIN(), m.price])]);
    }
    res.json(result);
  } catch (err) {
    console.error("tomato notify send error:", err);
    res.status(500).json({ error: "Could not send" });
  }
});
router.get("/admin/push/sources", requirePushKey, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT COALESCE(u.signup_source, 'unknown') AS source,
              COUNT(DISTINCT u.id) AS users,
              COUNT(DISTINCT p.user_id) AS subscribed
       FROM market_users u
       LEFT JOIN (SELECT user_id FROM push_subs UNION SELECT user_id FROM fcm_tokens) p ON p.user_id = u.id
       GROUP BY COALESCE(u.signup_source, 'unknown')
       ORDER BY users DESC`
    );
    res.json({ sources: rows });
  } catch (err) {
    console.error("push sources error:", err);
    res.status(500).json({ error: "Could not load" });
  }
});

router.post("/admin/push/send", requirePushKey, async (req, res) => {
  try {
    const title = String(req.body.title || "").trim().slice(0, 60);
    const message = String(req.body.message || "").trim().slice(0, 150);
        const source = String(req.body.source || "all");
    const OPEN = ["/home.html", "/Tomato%20prices%20page.html", "/nursery-marketplace.html", "/marketplace.html"];
    const openUrl = OPEN.includes(req.body.url) ? req.body.url : "/home.html";
    if (!title || !message) return res.status(400).json({ error: "Enter a title and a message" });

    let sql = `SELECT p.id, p.endpoint, p.p256dh, p.auth
               FROM push_subs p JOIN market_users u ON u.id = p.user_id`;
    const params = [];
    if (source === "unknown") sql += " WHERE u.signup_source IS NULL";
    else if (source !== "all") { sql += " WHERE u.signup_source = ?"; params.push(source); }

    const [subs] = await pool.query(sql, params);
    const payload = JSON.stringify({ title, body: message, url: openUrl });
    let sent = 0, failed = 0;
    const dead = [];
    await Promise.all(subs.map(async s => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload
        );
        sent++;
      } catch (e) {
        failed++;
        if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.id);
      }
    }));
    if (dead.length) await pool.query(`DELETE FROM push_subs WHERE id IN (?)`, [dead]);
    let appSql = "SELECT f.token FROM fcm_tokens f JOIN market_users u ON u.id = f.user_id";
    if (source === "unknown") appSql += " WHERE u.signup_source IS NULL";
    else if (source !== "all") appSql += " WHERE u.signup_source = ?";
    const [apps] = await pool.query(appSql, params);
    if (fcm) await Promise.all(apps.map(async a => {
      try {
        await fcm.send({ token: a.token, notification: { title, body: message }, data: { url: openUrl }, android: { priority: "high" } });
        sent++;
      } catch (e) {
        failed++;
        if (e.code === "messaging/registration-token-not-registered") await pool.query("DELETE FROM fcm_tokens WHERE token = ?", [a.token]);
      }
    }));
    res.json({ success: true, total: subs.length + apps.length, sent, failed });
  } catch (err) {
    console.error("push send error:", err);
    res.status(500).json({ error: "Could not send" });
  }
});

// Haversine formula - distance in km between two lat/long points
function getDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Main search - GET /api/marketplace/search
router.get("/search", async (req, res) => {
  try {
    const { product, lat, lng, minPrice, maxPrice, maxDistance, sort, shopId, shopType } = req.query;
    let query = `
            SELECT sls.product_name, sls.batch_info, sls.selling_price, sls.expire_date,
             sls.Product_Image, sls.shop_id, sls.barcode, sls.category,
             sls.discount_percent,
             si.shop_name, si.address,
             si.latitude, si.longitude,
             pi.extra_images, pi.product_video,
             pi.stage, pi.pot_size, pi.indoor_outdoor, pi.care_notes,
             pi.rating, pi.rating_count, pi.comments
      FROM stock_live_status sls
      JOIN shop_info si ON sls.shop_id = si.shop_id
      LEFT JOIN product_info pi ON sls.barcode = pi.barcode AND sls.shop_id = pi.shop_id
      WHERE sls.available_qty > 0
        AND sls.batch_status = 'ACTIVE'
        AND si.status = 'active'
               AND si.marketplace_status = 'active'
                AND (sls.shop_id LIKE 'NUR%' OR sls.expire_date >= CURDATE())
    `;
    const params = [];
    if (product) {
      query += " AND LOWER(sls.product_name) LIKE LOWER(?)";
      params.push(`%${product}%`);
    }
    if (minPrice) {
      query += " AND (sls.selling_price * (1 - sls.discount_percent / 100)) >= ?";
      params.push(Number(minPrice));
    }
    if (maxPrice) {
      query += " AND (sls.selling_price * (1 - sls.discount_percent / 100)) <= ?";
      params.push(Number(maxPrice));
    }
        if (shopId) {
      query += " AND sls.shop_id = ?";
      params.push(shopId);
    }
    if (shopType === 'nursery') {
      query += " AND sls.shop_id LIKE 'NUR%'";
    } else if (shopType === 'products') {
      query += " AND sls.shop_id NOT LIKE 'NUR%'";
    }
        const [rows] = await pool.query(query, params);

    // parse extra_images JSON for each row
        rows.forEach(row => {
      row.extra_images = row.extra_images ? JSON.parse(row.extra_images) : [];
      row.comments = row.comments || [];
      row.discount_percent = Number(row.discount_percent) || 0;
      row.final_price = Math.round(Number(row.selling_price) * (1 - row.discount_percent / 100) * 100) / 100;
    });

    // add distance to each row (only if customer's lat/lng was given)
    let results = rows.map(row => {
      let distanceKm = null;
      if (lat && lng && row.latitude && row.longitude) {
        distanceKm = getDistanceKm(Number(lat), Number(lng), Number(row.latitude), Number(row.longitude));
      }
      return { ...row, distanceKm };
    });

    // dedupe: one card per shop per product (collapse batches, keep cheapest)
    const seen = new Map();
    for (const r of results) {
      const key = `${r.shop_id}|${r.product_name.toLowerCase()}`;
      const existing = seen.get(key);
      if (!existing || r.final_price < existing.final_price) {
        seen.set(key, r);
      }
    }
    results = Array.from(seen.values());

    // filter by max distance if given
    if (maxDistance) {
      results = results.filter(r => r.distanceKm !== null && r.distanceKm <= Number(maxDistance));
    }

    // sort
    if (sort === "price") {
      results.sort((a, b) => a.final_price - b.final_price);
    } else if (sort === "distance" && lat && lng) {
      results.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
    }

    res.json(results);
  } catch (err) {
    console.error("Error in marketplace search:", err);
    res.status(500).json({ error: "Failed to search products" });
  }
});

// Autocomplete suggestions - GET /api/marketplace/suggest?q=sun
router.get("/suggest", async (req, res) => {
  try {
    const { q } = req.query;
    if (!q) return res.json([]);
    const [rows] = await pool.query(
      `SELECT DISTINCT product_name
 FROM stock_live_status
 WHERE LOWER(product_name) LIKE LOWER(?) AND batch_status = 'ACTIVE' AND available_qty > 0
 AND shop_id IN (SELECT shop_id FROM shop_info WHERE marketplace_status = 'active')
 LIMIT 10`,
      [`%${q}%`]
    );
    res.json(rows.map(r => r.product_name));
  } catch (err) {
    console.error("Error in marketplace suggest:", err);
    res.status(500).json({ error: "Failed to fetch suggestions" });
  }
});

// Shop search/autocomplete - GET /api/marketplace/shop-suggest?q=
router.get("/shop-suggest", async (req, res) => {
  try {
    const { q } = req.query;
    if (!q) return res.json([]);
    const [rows] = await pool.query(
      `SELECT shop_id, shop_name, address FROM shop_info
       WHERE status='active' AND marketplace_status='active' AND (LOWER(shop_name) LIKE LOWER(?) OR LOWER(shop_id) LIKE LOWER(?))
       LIMIT 10`,
      [`%${q}%`, `%${q}%`]
    );
    res.json(rows);
  } catch (err) {
    console.error("Error in shop suggest:", err);
    res.status(500).json({ error: "Failed to fetch shop suggestions" });
  }
});

// Owner contact - GET /api/marketplace/contact?shopId=   (LOGIN REQUIRED)
router.get("/contact", requireLogin, async (req, res) => {
  try {
    const { shopId } = req.query;
    if (!shopId) return res.status(400).json({ error: "shopId required" });
    const [rows] = await pool.query(
      `SELECT owner_name, contact_number FROM shop_info
       WHERE shop_id = ? AND status = 'active' AND marketplace_status = 'active'`,
      [shopId]
    );
    if (!rows.length) return res.status(404).json({ error: "Not found" });
    res.json(rows[0]);
  } catch (err) {
    console.error("Error in marketplace contact:", err);
    res.status(500).json({ error: "Failed to fetch contact" });
  }
});

// POST /api/marketplace/rate  -> add a rating + optional comment   (LOGIN REQUIRED)
// Reviewer name now comes from the logged-in account.
router.post("/rate", requireLogin, async (req, res) => {
  try {
    const { shopId, barcode, rating, text } = req.body;
    if (!shopId || !barcode || !rating) {
      return res.status(400).json({ error: "shopId, barcode and rating are required" });
    }
    const stars = Number(rating);
    if (stars < 1 || stars > 5) return res.status(400).json({ error: "Rating must be 1-5" });

    const [rows] = await pool.query(
      `SELECT rating, rating_count, comments FROM product_info
       WHERE barcode = ? AND shop_id = ?`,
      [barcode, shopId]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Product not found" });

    const existing = rows[0];
    const oldCount = Number(existing.rating_count) || 0;
    const oldAvg = Number(existing.rating) || 0;
    const newCount = oldCount + 1;
    const newAvg = ((oldAvg * oldCount) + stars) / newCount;

    let comments = existing.comments || [];
    if (text && text.trim()) {
      comments.unshift({ name: req.user.name, rating: stars, text: text.trim() });
      comments = comments.slice(0, 50); // keep latest 50
    }
    const commentsJson = JSON.stringify(comments);

    await pool.query(
      `UPDATE product_info
       SET rating = ?, rating_count = ?, comments = ?
       WHERE barcode = ? AND shop_id = ?`,
      [newAvg.toFixed(1), newCount, commentsJson, barcode, shopId]
    );

    res.json({ success: true, rating: Number(newAvg.toFixed(1)), rating_count: newCount });
  } catch (err) {
    console.error("Error in marketplace rate:", err);
    res.status(500).json({ error: "Failed to submit rating" });
  }
});

// POST /api/marketplace/track -> log a view/call/whatsapp event
router.post("/track", async (req, res) => {
  try {
    const { shopId, barcode, productName, eventType } = req.body;
    if (!shopId || !barcode || !eventType) {
      return res.status(400).json({ error: "shopId, barcode and eventType are required" });
    }
    if (!['view', 'call', 'whatsapp'].includes(eventType)) {
      return res.status(400).json({ error: "Invalid eventType" });
    }
    await pool.query(
      `INSERT INTO marketplace_events (shop_id, barcode, product_name, event_type) VALUES (?, ?, ?, ?)`,
      [shopId, barcode, productName || null, eventType]
    );
    res.json({ success: true });
  } catch (err) {
    console.error("Error in marketplace track:", err);
    res.status(500).json({ error: "Failed to log event" });
  }
});

// GET /api/marketplace/analytics?shopId=&from=&to= -> shop-level + per-product stats
router.get("/analytics", async (req, res) => {
  try {
    const { shopId, from, to } = req.query;
    if (!shopId) return res.status(400).json({ error: "shopId required" });

    let dateClause = "";
    const params = [shopId];
    if (from && to) {
      dateClause = " AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)";
      params.push(from, to);
    }

    const [totals] = await pool.query(
      `SELECT
         SUM(event_type = 'view') AS total_views,
         SUM(event_type = 'call') AS total_calls,
         SUM(event_type = 'whatsapp') AS total_whatsapp
       FROM marketplace_events
       WHERE shop_id = ?${dateClause}`,
      params
    );

    const [ratingRows] = await pool.query(
      `SELECT
         SUM(rating * rating_count) / NULLIF(SUM(rating_count), 0) AS avg_rating,
         SUM(rating_count) AS total_reviews
       FROM product_info
       WHERE shop_id = ?`,
      [shopId]
    );

        const perProductParams = [shopId, shopId];
    if (from && to) perProductParams.push(from, to);

    const [perProduct] = await pool.query(
      `SELECT me.barcode, me.product_name,
         SUM(me.event_type = 'view') AS views,
         SUM(me.event_type = 'call') AS calls,
         SUM(me.event_type = 'whatsapp') AS whatsapp,
         pr.rating, pr.rating_count
       FROM marketplace_events me
       LEFT JOIN (
         SELECT barcode, rating, rating_count
         FROM product_info
         WHERE shop_id = ?
       ) pr ON me.barcode = pr.barcode
       WHERE me.shop_id = ?${dateClause}
       GROUP BY me.barcode, me.product_name, pr.rating, pr.rating_count
       ORDER BY views DESC`,
      perProductParams
    );
    const [trend] = await pool.query(
      `SELECT DATE(created_at) AS day, SUM(event_type = 'view') AS views
       FROM marketplace_events
       WHERE shop_id = ?${dateClause}
       GROUP BY DATE(created_at)
       ORDER BY day ASC`,
      params
    );

    res.json({
      totals: {
        views: Number(totals[0].total_views) || 0,
        calls: Number(totals[0].total_calls) || 0,
        whatsapp: Number(totals[0].total_whatsapp) || 0
      },
      avgRating: ratingRows[0].avg_rating ? Number(ratingRows[0].avg_rating).toFixed(1) : "0.0",
      totalReviews: Number(ratingRows[0].total_reviews) || 0,
      perProduct,
      trend
    });
  } catch (err) {
    console.error("Error in marketplace analytics:", err);
    res.status(500).json({ error: "Failed to fetch analytics" });
  }
});

// ============================================================
// POST /api/marketplace/reset-password  (NO OTP - simple version)
// ============================================================
router.post("/reset-password", async (req, res) => {
  try {
    const mobile = String(req.body.mobile || "").replace(/\s/g, "");
    const password = String(req.body.password || "");

    const mErr = mobileError(mobile);
    if (mErr) return fieldErr(res, 400, "mobile", mErr);
    if (password.length < 6) return fieldErr(res, 400, "newpw", "Password needs at least 6 characters");

    const [rows] = await pool.query(`SELECT id FROM market_users WHERE mobile = ?`, [mobile]);
    if (!rows.length) return fieldErr(res, 404, "mobile", "No account found for this number.");

    await pool.query(`UPDATE market_users SET password_hash = ? WHERE id = ?`, [await hashPassword(password), rows[0].id]);
    await pool.query(`DELETE FROM market_sessions WHERE user_id = ?`, [rows[0].id]);

    res.json({ success: true, message: "Password changed successfully" });
  } catch (err) {
    console.error("market reset error:", err);
    res.status(500).json({ success: false, message: "Could not change password" });
  }
});

// ============================================================
// ADMIN ANALYTICS ROUTES
// ============================================================

// No separate admin key — these routes are reached only through the
// Analytics tab inside admin.html, which already sits behind its own login.
function requireAdmin(req, res, next) { next(); }
function rangeFrom(req) {
  const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const f = req.query.from, t = req.query.to;
  return ok(f) && ok(t) && f <= t ? { from: f, to: t } : null;
}
const colCache = {};
async function hasCol(table, col) {
  const k = table + "." + col;
  if (k in colCache) return colCache[k];
  const [r] = await pool.query(
    "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1",
    [table, col]
  );
  return (colCache[k] = r.length > 0);
}

// GET /api/marketplace/admin/overview
router.get("/admin/overview", requireAdmin, async (req, res) => {
  try {
    const [[accountsRow]] = await pool.query(`SELECT COUNT(*) AS total FROM market_users`);

    const [[shopsRow]] = await pool.query(
      `SELECT
         SUM(shop_id LIKE 'NUR%') AS nurseries,
         SUM(shop_id NOT LIKE 'NUR%') AS product_shops,
         COUNT(*) AS total
       FROM shop_info
       WHERE status = 'active' AND marketplace_status = 'active'`
    );

    const [[listingsRow]] = await pool.query(
      `SELECT
         SUM(shop_id LIKE 'NUR%') AS nursery_listings,
         SUM(shop_id NOT LIKE 'NUR%') AS product_listings,
         COUNT(*) AS total
       FROM stock_live_status
       WHERE available_qty > 0 AND batch_status = 'ACTIVE'`
    );

    const [[eventsTotal]] = await pool.query(
      `SELECT
         SUM(event_type = 'view') AS views,
         SUM(event_type = 'call') AS calls,
         SUM(event_type = 'whatsapp') AS whatsapp
       FROM marketplace_events
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)`
    );

        const r = rangeFrom(req);
    const ev = r ? "DATE(created_at) BETWEEN ? AND ?" : "created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)";
    const ep = r ? [r.from, r.to] : [];
    const [trend] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day,
         SUM(event_type = 'view') AS views,
         SUM(event_type = 'call') AS calls,
         SUM(event_type = 'whatsapp') AS whatsapp
       FROM marketplace_events
       WHERE ${ev}
       GROUP BY day ORDER BY day ASC`, ep
    );
    const lr = req.query.lf === "1" ? r : null;
    const sd = lr && (await hasCol("shop_info", "created_at")) ? " AND DATE(created_at) BETWEEN ? AND ?" : "";
    const [[splitRow]] = await pool.query(
      `SELECT SUM(shop_id LIKE 'NUR%') AS nurseries, SUM(shop_id NOT LIKE 'NUR%') AS product_shops
       FROM shop_info WHERE status = 'active' AND marketplace_status = 'active'${sd}`,
      sd ? [lr.from, lr.to] : []
    );
    const [signupTrend] = await pool.query(
      `SELECT DATE(created_at) AS day, COUNT(*) AS count
       FROM market_users
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       GROUP BY DATE(created_at)
       ORDER BY day ASC`
    );

    res.json({
      accounts: Number(accountsRow.total) || 0,
      shops: {
        total: Number(shopsRow.total) || 0,
        nurseries: Number(shopsRow.nurseries) || 0,
        productShops: Number(shopsRow.product_shops) || 0
      },
      listings: {
        total: Number(listingsRow.total) || 0,
        nursery: Number(listingsRow.nursery_listings) || 0,
        product: Number(listingsRow.product_listings) || 0
      },
      events30d: {
        views: Number(eventsTotal.views) || 0,
        calls: Number(eventsTotal.calls) || 0,
        whatsapp: Number(eventsTotal.whatsapp) || 0
      },
        trend,
      split: { nurseries: Number(splitRow.nurseries) || 0, productShops: Number(splitRow.product_shops) || 0 },
      signupTrend
    });
  } catch (err) {
    console.error("admin overview error:", err);
    res.status(500).json({ error: "Failed to load overview" });
  }
});

// GET /api/marketplace/admin/accounts
router.get("/admin/accounts", requireAdmin, async (req, res) => {
  try {
    const r = rangeFrom(req);
    const lr = req.query.lf === "1" ? r : null;
    const [[totals]] = await pool.query(`SELECT COUNT(*) AS total FROM market_users`);

    const [[shopOwners]] = await pool.query(
      `SELECT
         SUM(shop_id LIKE 'NUR%') AS nursery_owners,
         SUM(shop_id NOT LIKE 'NUR%') AS shop_owners
       FROM shop_info
       WHERE status = 'active' AND marketplace_status = 'active'`
    );

    const [[active30]] = await pool.query(
      `SELECT COUNT(DISTINCT user_id) AS active_users
       FROM market_sessions
       WHERE expires_at > DATE_SUB(NOW(), INTERVAL 27 DAY)`
    );

        const [recentUsers] = await pool.query(
      `SELECT id, name, mobile, signup_source, created_at
       FROM market_users
       ${lr ? "WHERE DATE(created_at) BETWEEN ? AND ?" : ""}
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      lr ? [lr.from, lr.to] : []
    );
    res.json({
      totalAccounts: Number(totals.total) || 0,
      nurseryOwners: Number(shopOwners.nursery_owners) || 0,
      shopOwners: Number(shopOwners.shop_owners) || 0,
      activeLast30Days: Number(active30.active_users) || 0,
      recentUsers
    });
  } catch (err) {
    console.error("admin accounts error:", err);
    res.status(500).json({ error: "Failed to load account stats" });
  }
});

// GET /api/marketplace/admin/nurseries
router.get("/admin/nurseries", requireAdmin, async (req, res) => {
  try {
        const r = rangeFrom(req);
    const lr = req.query.lf === "1" ? r : null;
    const lf = lr && (await hasCol("stock_live_status", "created_at"));
    const lw = lf ? " AND DATE(sls.created_at) BETWEEN ? AND ?" : "";
    const lp = lf ? [lr.from, lr.to] : [];
    const ev = r ? "DATE(created_at) BETWEEN ? AND ?" : "created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)";
    const ep = r ? [r.from, r.to] : [];
    const [[stats]] = await pool.query(
      `SELECT
         COUNT(DISTINCT si.shop_id) AS active_nurseries,
         COUNT(sls.barcode) AS listings,
         AVG(pi.rating) AS avg_rating
       FROM shop_info si
       JOIN stock_live_status sls ON sls.shop_id = si.shop_id
       LEFT JOIN product_info pi ON pi.barcode = sls.barcode AND pi.shop_id = sls.shop_id
       WHERE si.shop_id LIKE 'NUR%' AND si.status = 'active' AND si.marketplace_status = 'active'
         AND sls.available_qty > 0 AND sls.batch_status = 'ACTIVE'`
    );

    const [byType] = await pool.query(
      `SELECT pi.indoor_outdoor AS label, COUNT(*) AS count
       FROM stock_live_status sls
       JOIN product_info pi ON pi.barcode = sls.barcode AND pi.shop_id = sls.shop_id
       WHERE sls.shop_id LIKE 'NUR%' AND sls.available_qty > 0 AND sls.batch_status = 'ACTIVE'
         AND pi.indoor_outdoor IS NOT NULL AND pi.indoor_outdoor != ''${lw}
              GROUP BY pi.indoor_outdoor
       ORDER BY pi.indoor_outdoor ASC`, lp
    );

    const [byStage] = await pool.query(
      `SELECT pi.stage AS label, COUNT(*) AS count
       FROM stock_live_status sls
       JOIN product_info pi ON pi.barcode = sls.barcode AND pi.shop_id = sls.shop_id
       WHERE sls.shop_id LIKE 'NUR%' AND sls.available_qty > 0 AND sls.batch_status = 'ACTIVE'
         AND pi.stage IS NOT NULL AND pi.stage != ''${lw}
              GROUP BY pi.stage
       ORDER BY pi.stage ASC`, lp
    );

           const [topNurseries] = await pool.query(
      `SELECT si.shop_id, si.shop_name, si.address,
         COALESCE((SELECT SUM(event_type = 'view') FROM marketplace_events
           WHERE shop_id = si.shop_id AND ${ev}), 0) AS views,
         COALESCE((SELECT SUM(event_type IN ('call','whatsapp')) FROM marketplace_events
           WHERE shop_id = si.shop_id AND ${ev}), 0) AS contacts,
         (SELECT AVG(rating) FROM product_info WHERE shop_id = si.shop_id) AS rating
       FROM shop_info si
       WHERE si.shop_id LIKE 'NUR%' AND si.status = 'active' AND si.marketplace_status = 'active'
       ORDER BY views DESC
             LIMIT 10`, [...ep, ...ep]
    );

    res.json({
      activeNurseries: Number(stats.active_nurseries) || 0,
      listings: Number(stats.listings) || 0,
      avgRating: stats.avg_rating ? Number(stats.avg_rating).toFixed(1) : "0.0",
      byType,
      byStage,
      topNurseries
    });
  } catch (err) {
    console.error("admin nurseries error:", err);
    res.status(500).json({ error: "Failed to load nursery stats" });
  }
});

// GET /api/marketplace/admin/products
router.get("/admin/products", requireAdmin, async (req, res) => {
  try {
        const r = rangeFrom(req);
    const lr = req.query.lf === "1" ? r : null;
    const lf = lr && (await hasCol("stock_live_status", "created_at"));
    const lw = lf ? " AND DATE(sls.created_at) BETWEEN ? AND ?" : "";
    const lwp = lf ? " AND DATE(created_at) BETWEEN ? AND ?" : "";
    const lp = lf ? [lr.from, lr.to] : [];
    const ev = r ? "DATE(created_at) BETWEEN ? AND ?" : "created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)";
    const ep = r ? [r.from, r.to] : [];
    const [[stats]] = await pool.query(
      `SELECT
         COUNT(DISTINCT si.shop_id) AS active_shops,
         COUNT(sls.barcode) AS listings,
         AVG(pi.rating) AS avg_rating
       FROM shop_info si
       JOIN stock_live_status sls ON sls.shop_id = si.shop_id
       LEFT JOIN product_info pi ON pi.barcode = sls.barcode AND pi.shop_id = sls.shop_id
       WHERE si.shop_id NOT LIKE 'NUR%' AND si.status = 'active' AND si.marketplace_status = 'active'
         AND sls.available_qty > 0 AND sls.batch_status = 'ACTIVE'`
    );

    const [byCategory] = await pool.query(
      `SELECT sls.category AS label, COUNT(*) AS count
       FROM stock_live_status sls
       WHERE sls.shop_id NOT LIKE 'NUR%' AND sls.available_qty > 0 AND sls.batch_status = 'ACTIVE'
         AND sls.category IS NOT NULL AND sls.category != ''${lw}
       GROUP BY sls.category
             ORDER BY count DESC, sls.category ASC`, lp
    );

    const [byPriceBand] = await pool.query(
      `SELECT
         CASE
           WHEN final_price < 100 THEN 'Under ₹100'
           WHEN final_price < 300 THEN '₹100–300'
           WHEN final_price < 700 THEN '₹300–700'
           WHEN final_price < 1500 THEN '₹700–1,500'
           WHEN final_price < 5000 THEN '₹1,500–5,000'
           ELSE 'Over ₹5,000'
         END AS label,
         COUNT(*) AS count
       FROM (
         SELECT (selling_price * (1 - discount_percent / 100)) AS final_price
         FROM stock_live_status
         WHERE shop_id NOT LIKE 'NUR%' AND available_qty > 0 AND batch_status = 'ACTIVE'${lwp}
       ) t
              GROUP BY label
       ORDER BY MIN(final_price) ASC`, lp
    );

        const [topShops] = await pool.query(
      `SELECT si.shop_id, si.shop_name,
         (SELECT category FROM stock_live_status WHERE shop_id = si.shop_id LIMIT 1) AS category,
         COALESCE((SELECT SUM(event_type = 'view') FROM marketplace_events
           WHERE shop_id = si.shop_id AND ${ev}), 0) AS views,
         COALESCE((SELECT SUM(event_type IN ('call','whatsapp')) FROM marketplace_events
           WHERE shop_id = si.shop_id AND ${ev}), 0) AS contacts,
         (SELECT AVG(rating) FROM product_info WHERE shop_id = si.shop_id) AS rating
       FROM shop_info si
       WHERE si.shop_id NOT LIKE 'NUR%' AND si.status = 'active' AND si.marketplace_status = 'active'
       ORDER BY views DESC
              LIMIT 10`, [...ep, ...ep]
    );

    res.json({
      activeShops: Number(stats.active_shops) || 0,
      listings: Number(stats.listings) || 0,
      avgRating: stats.avg_rating ? Number(stats.avg_rating).toFixed(1) : "0.0",
      byCategory,
      byPriceBand,
      topShops
    });
  } catch (err) {
    console.error("admin products error:", err);
    res.status(500).json({ error: "Failed to load product stats" });
  }
});
// GET /api/marketplace/admin/signups?days=30
router.get("/admin/signups", requireAdmin, async (req, res) => {
  try {
    const ist = ms => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const today = ist(Date.now());
    const r = rangeFrom(req);
    const from = r ? r.from : ist(Date.now() - 6 * 864e5);
    const to = r ? r.to : today;
    const [days] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS count
       FROM market_users
       WHERE DATE(created_at) BETWEEN ? AND ?
       GROUP BY day ORDER BY day`,
      [from, to]
    );
    res.json({ today, days });
  } catch (err) {
    console.error("admin signups error:", err);
    res.status(500).json({ error: "Failed to load signups" });
  }
});
module.exports = router;
