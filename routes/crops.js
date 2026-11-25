// routes/crops.js  - Brinjal, Cucumber, Chilli, Onion, Ladies finger prices from data.gov.in (Agmarknet)
const express = require("express");
const pool = require("../db/pool");
const router = express.Router();

const API_URL = "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24";
// crop key -> exact commodity names used by Agmarknet
const CROPS = {
  brinjal: ["Brinjal"],
  cucumber: ["Cucumbar(Kheera)"],
  chilli: ["Green Chilli"],
  onion: ["Onion"],
  ladyfinger: ["Bhindi(Ladies Finger)", "Ladies Finger"],
  potato: ["Potato"],
carrot: ["Carrot"],
cabbage: ["Cabbage"],
  corn: ["Maize"],
  banana: ["Banana"]
};

pool.query(`CREATE TABLE IF NOT EXISTS crop_prices (
  crop VARCHAR(20) NOT NULL,
  state VARCHAR(60) NOT NULL,
  market VARCHAR(100) NOT NULL,
  price_date DATE NOT NULL,
  min_price DECIMAL(10,2) NOT NULL,
  max_price DECIMAL(10,2) NOT NULL,
  modal_price DECIMAL(10,2) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (crop, state, market, price_date),
  INDEX (crop, price_date)
)`).catch((e) => console.error("crop_prices table error:", e));

function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
function hourIST() {
  return Number(new Date().toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }));
}
function isDate(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function addDays(s, n) {
  const d = new Date(s + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function dmy(s) { return s.split("-").reverse().join("-"); }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ---------- fetch from data.gov.in ----------
async function fetchPage(name, isoDate, offset) {
  const u = new URL(API_URL);
  u.searchParams.set("api-key", process.env.DATA_GOV_API_KEY || "");
  u.searchParams.set("format", "json");
  u.searchParams.set("limit", "1000");
  u.searchParams.set("offset", String(offset));
  u.searchParams.set("filters[Commodity]", name);
  u.searchParams.set("filters[Arrival_Date]", dmy(isoDate));
  const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36" }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function fetchAll(name, isoDate) {
  let all = [];
  for (let page = 0; page < 10; page++) {
    const j = await fetchPage(name, isoDate, page * 1000);
    const recs = j.records || [];
    all = all.concat(recs);
    if (recs.length < 1000) break;
    await sleep(300);
  }
  return all;
}

async function saveDay(crop, isoDate, records) {
  const g = {};
  for (const r of records) {
    const state = String(r.State || "").trim();
    const market = String(r.Market || "").replace(/\s*\(?APMC\)?\s*$/i, "").trim();
    const mn = Number(r.Min_Price), mx = Number(r.Max_Price), md = Number(r.Modal_Price);
    if (!state || !market || !(md > 0) || md > 100000 || !(mn > 0) || !(mx > 0)) continue;
    const k = state + "||" + market;
    if (!g[k]) g[k] = { state, market, mn: [], mx: [], md: [] };
    g[k].mn.push(mn); g[k].mx.push(mx); g[k].md.push(md);
  }
  const values = Object.values(g).map((x) => [
    crop, x.state.slice(0, 60), x.market.slice(0, 100), isoDate,
    Math.min.apply(null, x.mn), Math.max.apply(null, x.mx),
    Math.round(x.md.reduce((a, b) => a + b, 0) / x.md.length)
  ]);
  for (let i = 0; i < values.length; i += 300) {
    await pool.query(
      `INSERT INTO crop_prices (crop, state, market, price_date, min_price, max_price, modal_price)
       VALUES ?
       ON DUPLICATE KEY UPDATE
         updated_at = IF(min_price <> VALUES(min_price) OR max_price <> VALUES(max_price) OR modal_price <> VALUES(modal_price), NOW(), updated_at),
         min_price = VALUES(min_price), max_price = VALUES(max_price), modal_price = VALUES(modal_price)`,
      [values.slice(i, i + 300)]
    );
  }
  return values.length;
}

let running = false, lastRun = 0;
async function refreshAll() {
  if (running || Date.now() - lastRun < 4 * 60 * 1000) return;
  if (!process.env.DATA_GOV_API_KEY) { console.error("crops: DATA_GOV_API_KEY is missing"); return; }
  running = true;
  lastRun = Date.now();
  try {
    const today = todayIST();
    for (const crop of Object.keys(CROPS)) {
      let saved = 0;
      for (const name of CROPS[crop]) {
        for (const back of [0, 1, 2]) {
          const d = addDays(today, -back);
          try {
            const recs = await fetchAll(name, d);
            saved += await saveDay(crop, d, recs);
          } catch (e) { console.error("crops fetch " + name + " " + d + ":", e.message, e.cause && (e.cause.code || e.cause.message)); }
          await sleep(300);
        }
      }
      console.log("crops: " + crop + " saved " + saved + " market rows");
    }
  } finally { running = false; }
}

// every 30 min (6 AM to 9 PM India time), and once shortly after start
setTimeout(() => refreshAll().catch(() => {}), 20000);
setInterval(() => { const h = hourIST(); if (h >= 6 && h < 21) refreshAll().catch(() => {}); }, 30 * 60 * 1000);

// One-time catch-up: fill the last 30 days (skips days that are already saved)
const BACKFILL_DAYS = 30;
let backfilling = false;
async function backfillOld() {
  if (backfilling || !process.env.DATA_GOV_API_KEY) return;
  backfilling = true;
  try {
    const today = todayIST();
    for (const crop of Object.keys(CROPS)) {
      let saved = 0;
      for (let back = 3; back < BACKFILL_DAYS; back++) {
        const d = addDays(today, -back);
        try {
          const [[has]] = await pool.query("SELECT COUNT(*) AS n FROM crop_prices WHERE crop = ? AND price_date = ?", [crop, d]);
          if (has.n) continue;
          for (const name of CROPS[crop]) {
            const recs = await fetchAll(name, d);
            saved += await saveDay(crop, d, recs);
            await sleep(500);
          }
        } catch (e) { console.error("crops backfill " + crop + " " + d + ":", e.message); }
        await sleep(500);
      }
      console.log("crops backfill: " + crop + " saved " + saved + " market rows");
    }
  } finally { backfilling = false; }
}
setTimeout(() => backfillOld().catch(() => {}), 90000);

// Wake-up + refresh link for a free pinger (needs CROPS_REFRESH_SECRET in Render)
router.get("/refresh-now", (req, res) => {
  const s = process.env.CROPS_REFRESH_SECRET;
  if (!s || req.query.secret !== s) return res.status(403).json({ error: "Not allowed" });
  refreshAll().catch(() => {});
  res.json({ ok: true });
});

// ---------- read ----------
const kg = (v) => Math.round(Number(v) / 10) / 10;
function median(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const r1 = (v) => Math.round(v * 10) / 10;

// GET /api/crops/brinjal  (optional ?date=YYYY-MM-DD)
router.get("/:crop", async (req, res) => {
  try {
    const crop = req.params.crop;
    if (!CROPS[crop]) return res.status(404).json({ error: "Unknown crop" });
    res.set("Cache-Control", "no-store");
    const today = todayIST();
    const date = isDate(req.query.date) && req.query.date <= today ? req.query.date : today;
    // today selected: look back 3 days. Past date selected: that day only.
    const from = date === today ? addDays(date, -2) : date;
    const [[has]] = await pool.query(
      "SELECT COUNT(*) AS n FROM crop_prices WHERE crop = ? AND price_date BETWEEN ? AND ?",
      [crop, from, date]
    );
    if (!has.n) return res.json({ crop, date: null, today, states: [] });

    const [rows] = await pool.query(
      `SELECT state, market, DATE_FORMAT(price_date, '%Y-%m-%d') AS d, min_price, max_price, modal_price, updated_at
       FROM crop_prices WHERE crop = ? AND price_date BETWEEN ? AND ?`,
      [crop, addDays(date, -9), date]
    );

    const byState = {};
    rows.forEach((r) => { (byState[r.state] = byState[r.state] || []).push(r); });

    const states = Object.keys(byState).map((st) => {
      const all = byState[st];
      // newest row of each market, inside the allowed days
      const latest = {};
      all.forEach((r) => {
        if (r.d < from) return;
        if (!latest[r.market] || r.d > latest[r.market].d) latest[r.market] = r;
      });
      const cur = Object.keys(latest).map((k) => latest[k]);
      if (!cur.length) return null;
      // state price = markets of the newest day only
      const stateDay = cur.reduce((m, r) => (r.d > m ? r.d : m), "");
      const dayRows = cur.filter((r) => r.d === stateDay);
      const earlier = all.filter((r) => r.d < stateDay).map((r) => r.d).sort();
      const prevDate = earlier.length ? earlier[earlier.length - 1] : null;
      const prevMed = prevDate ? median(all.filter((r) => r.d === prevDate).map((r) => Number(r.modal_price))) : null;
      const price = median(dayRows.map((r) => Number(r.modal_price)));

      const markets = cur.map((r) => {
        const old = all.filter((x) => x.market === r.market && x.d < r.d).sort((a, b) => (a.d < b.d ? 1 : -1))[0];
        return {
          market: r.market, d: r.d, min: kg(r.min_price), max: kg(r.max_price), price: kg(r.modal_price),
          change: old ? r1(kg(r.modal_price) - kg(old.modal_price)) : null,
          updated: r.updated_at
        };
      }).sort((a, b) => a.market.localeCompare(b.market));

      return {
        state: st, d: stateDay, price: kg(price), change: prevMed == null ? null : r1(kg(price) - kg(prevMed)),
        count: markets.length,
        updated: dayRows.reduce((m, r) => (!m || r.updated_at > m ? r.updated_at : m), null),
        markets
      };
    }).filter(Boolean).sort((a, b) => a.state.localeCompare(b.state));

    res.json({ crop, date, today, states });
  } catch (e) {
    console.error("crops read error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// ---------- crop page: markets list, 10 at a time ----------
function hav(lat1, lon1, lat2, lon2) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function num(v) { return v === undefined || v === "" ? NaN : Number(v); }

// Road distance (km) from OSRM. Returns null if it fails.
const ROAD = new Map();
async function roadKm(lat, lon, pts) {
  const coords = [lon + "," + lat].concat(pts.map((p) => p._lon + "," + p._lat)).join(";");
  if (ROAD.has(coords)) return ROAD.get(coords);
  try {
    const u = "https://router.project-osrm.org/table/v1/driving/" + coords + "?sources=0&annotations=distance";
    const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "LocalMart/1.0 (market price site)" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    if (j.code !== "Ok" || !j.distances || !j.distances[0]) return null;
    const out = j.distances[0].slice(1).map((m) => (m == null ? null : Math.round(m / 100) / 10));
    if (ROAD.size > 300) ROAD.delete(ROAD.keys().next().value);
    ROAD.set(coords, out);
    return out;
  } catch (e) {
    return null;
  }
}

// GET /api/crops/brinjal/markets?lat=..&lon=..&q=..&offset=0
router.get("/:crop/markets", async (req, res) => {
  try {
    const crop = req.params.crop;
    if (!CROPS[crop]) return res.status(404).json({ error: "Unknown crop" });
    res.set("Cache-Control", "no-store");
    const today = todayIST();
    const from = addDays(today, -2);
    const lat = num(req.query.lat), lon = num(req.query.lon);
    const hasLoc = lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
    const q = String(req.query.q || "").trim().toLowerCase().slice(0, 40);
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

    const [rows] = await pool.query(
      `SELECT p.state, p.market, DATE_FORMAT(p.price_date, '%Y-%m-%d') AS d, p.modal_price,
              m.district, m.lat, m.lon
       FROM crop_prices p
       JOIN markets m ON m.state = p.state AND m.market = p.market AND m.status IN ('ok','verified')
       WHERE p.crop = ? AND p.price_date BETWEEN ? AND ?`,
      [crop, addDays(today, -9), today]
    );

    const g = {};
    rows.forEach((r) => { const k = r.state + "||" + r.market; (g[k] = g[k] || []).push(r); });

    let list = [];
    Object.keys(g).forEach((k) => {
      const a = g[k].sort((x, y) => (x.d < y.d ? 1 : -1)); // newest first
      const cur = a[0];
      if (cur.d < from) return;
      const old = a[1];
      list.push({
        market: cur.market, state: cur.state, district: cur.district || "",
        d: cur.d, price: kg(cur.modal_price),
        change: old ? r1(kg(cur.modal_price) - kg(old.modal_price)) : null,
        days: a.length,
        km: hasLoc ? Math.round(hav(lat, lon, Number(cur.lat), Number(cur.lon))) : null,
        _lat: Number(cur.lat), _lon: Number(cur.lon)
      });
    });

    if (q) list = list.filter((x) => (x.market + " " + x.district + " " + x.state).toLowerCase().indexOf(q) > -1);
    if (hasLoc) {
      list.sort((x, y) => x.km - y.km);
      const top = list.slice(0, 40);
      const rk = await roadKm(lat, lon, top);
      if (rk) {
        top.forEach((x, i) => { if (rk[i] != null) x.km = rk[i]; });
        top.sort((x, y) => x.km - y.km);
        list = top.concat(list.slice(40));
      }
    }
    else if (q) list.sort((x, y) => x.market.localeCompare(y.market));
    else list.sort((x, y) => y.days - x.days || x.market.localeCompare(y.market)); // popular

    res.json({ crop, today, near: hasLoc, total: list.length, offset, items: list.slice(offset, offset + 10).map(({ _lat, _lon, ...x }) => x) });
  } catch (e) {
    console.error("crops markets error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
// GET /api/crops/brinjal/history?state=..&market=..&days=7  (or &from=..&to=..)
router.get("/:crop/history", async (req, res) => {
  try {
    const crop = req.params.crop;
    if (!CROPS[crop]) return res.status(404).json({ error: "Unknown crop" });
    res.set("Cache-Control", "no-store");
    const state = String(req.query.state || "").slice(0, 60);
    const market = String(req.query.market || "").slice(0, 100);
    if (!state || !market) return res.status(400).json({ error: "Missing market" });
    const today = todayIST();
    let from, to = today;
    if (isDate(req.query.from) && isDate(req.query.to)) {
      from = req.query.from;
      to = req.query.to > today ? today : req.query.to;
      if (from > to) return res.status(400).json({ error: "Bad dates" });
      if (from < addDays(to, -365)) from = addDays(to, -365);
    } else {
      const days = Number(req.query.days) === 30 ? 30 : 7;
      from = addDays(today, -(days - 1));
    }
    const [rows] = await pool.query(
      `SELECT DATE_FORMAT(price_date, '%Y-%m-%d') AS d, min_price, max_price, modal_price
       FROM crop_prices WHERE crop = ? AND state = ? AND market = ? AND price_date BETWEEN ? AND ?
       ORDER BY price_date`,
      [crop, state, market, from, to]
    );
    res.json({
      crop, state, market, from, to,
      points: rows.map((r) => ({ d: r.d, price: kg(r.modal_price), min: kg(r.min_price), max: kg(r.max_price) }))
    });
  } catch (e) {
    console.error("crops history error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
module.exports = router;
