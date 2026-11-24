// routes/markets.js - Step 1: collect all markets (state, district, market) into a new `markets` table.
// Does NOT touch crop_prices or any page. Locations (lat/lon) are filled in Step 2.
const express = require("express");
const pool = require("../db/pool");
const router = express.Router();

const API_URL = "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24";
const COMMODITIES = ["Brinjal", "Cucumbar(Kheera)", "Green Chilli", "Onion", "Bhindi(Ladies Finger)", "Ladies Finger", "Potato", "Carrot", "Cabbage", "Maize", "Banana", "Tomato"];

pool.query(`CREATE TABLE IF NOT EXISTS markets (
  state VARCHAR(60) NOT NULL,
  market VARCHAR(100) NOT NULL,
  district VARCHAR(80) NOT NULL DEFAULT '',
  lat DECIMAL(9,6) NULL,
  lon DECIMAL(9,6) NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'new',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (state, market)
)`).catch((e) => console.error("markets table error:", e));

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function todayIST() { return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); }
function addDays(s, n) { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function dmy(s) { return s.split("-").reverse().join("-"); }
function cleanMarket(m) { return String(m || "").replace(/\s*\(?APMC\)?\s*$/i, "").trim(); }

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

const job = { running: false, started: null, finished: null, sample: null, apiMarkets: 0, error: null, requests: 0, records: 0, fetchErrors: [] };

async function collect() {
  job.running = true; job.started = new Date().toISOString(); job.finished = null; job.error = null; job.sample = null; job.apiMarkets = 0; job.requests = 0; job.records = 0; job.fetchErrors = [];
  try {
    // 1) every market already saved in crop_prices (no district yet)
    await pool.query("INSERT IGNORE INTO markets (state, market) SELECT DISTINCT state, market FROM crop_prices");

    // 2) read the government data again, to get the district of each market
    if (process.env.DATA_GOV_API_KEY) {
      const today = todayIST();
      const seen = {};
      for (const name of COMMODITIES) {
        for (const back of [0, 1, 2, 3]) {
          const d = addDays(today, -back);
          try {
            for (let page = 0; page < 10; page++) {
              const j = await fetchPage(name, d, page * 1000);
              job.requests++;
              const recs = j.records || [];
              job.records += recs.length;
              if (!recs.length && job.fetchErrors.length < 3 && !j.records) job.fetchErrors.push(name + " " + d + ": no records field. " + JSON.stringify(j).slice(0, 200));
              if (!job.sample && recs[0]) job.sample = recs[0];
              recs.forEach((r) => {
                const state = String(r.State || "").trim();
                const market = cleanMarket(r.Market);
                const district = String(r.District || "").trim();
                if (state && market) seen[state + "||" + market] = [state.slice(0, 60), market.slice(0, 100), district.slice(0, 80)];
              });
              if (recs.length < 1000) break;
              await sleep(300);
            }
          } catch (e) { console.error("markets fetch " + name + " " + d + ":", e.message); if (job.fetchErrors.length < 5) job.fetchErrors.push(name + " " + d + ": " + e.message + (e.cause ? " / " + (e.cause.code || e.cause.message) : "")); }
          await sleep(300);
        }
      }
      const values = Object.values(seen);
      job.apiMarkets = values.length;
      for (let i = 0; i < values.length; i += 300) {
        await pool.query(
          `INSERT INTO markets (state, market, district) VALUES ?
           ON DUPLICATE KEY UPDATE district = IF(district = '', VALUES(district), district)`,
          [values.slice(i, i + 300)]
        );
      }
    } else {
      job.error = "DATA_GOV_API_KEY is missing, so districts were not collected";
    }
  } catch (e) {
    job.error = e.message;
    console.error("markets collect error:", e);
  } finally {
    job.running = false; job.finished = new Date().toISOString();
  }
}

function allowed(req) {
  const s = process.env.CROPS_REFRESH_SECRET;
  return s && req.query.secret === s;
}

// Start collecting:  /api/markets/collect?secret=YOUR_SECRET
router.get("/collect", (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  if (job.running) return res.json({ ok: true, message: "Already running" });
  collect().catch(() => {});
  res.json({ ok: true, message: "Started. Check /api/markets/status?secret=... after 2-3 minutes" });
});

// Progress and counts:  /api/markets/status?secret=YOUR_SECRET
router.get("/status", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [[t]] = await pool.query("SELECT COUNT(*) AS total, SUM(district <> '') AS with_district, SUM(lat IS NOT NULL) AS with_location FROM markets");
    const [byState] = await pool.query("SELECT state, COUNT(*) AS markets FROM markets GROUP BY state ORDER BY markets DESC");
    res.json({ job, counts: t, byState });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Full list:  /api/markets/list?secret=YOUR_SECRET
router.get("/list", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [rows] = await pool.query("SELECT state, district, market, lat, lon, status FROM markets ORDER BY state, district, market");
    res.json({ count: rows.length, markets: rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
