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

// ================= Step 2: find latitude and longitude (Photon / OpenStreetMap) =================
pool.query("ALTER TABLE markets ADD COLUMN found_name VARCHAR(200) NULL").catch(() => {});
pool.query("ALTER TABLE markets ADD COLUMN found_district VARCHAR(80) NULL").catch(() => {});

const STATE_FIX = { "Keralam": "Kerala", "Chattisgarh": "Chhattisgarh", "NCT of Delhi": "Delhi", "Andaman and Nicobar": "Andaman and Nicobar Islands" };
const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");

// FIX 1: remove extra words before searching
function cleanName(m) {
  let n = String(m || "");
  n = n.replace(/\(.*?\)/g, " ");                       // remove (Uzhavar Sandhai), (F&V), (Khadiki)
  n = n.replace(/\b(APMC|Uzhavar Sandhai|Rythu Bazar|RBZ|RM|F&V|FF&V|FV|VFPCK|PMY|SMY|Sub ?yard|Grain|Veg\.? ?market|Vegetable|Market|Mandi|Union|New Grain)\b/gi, " ");
  n = n.replace(/\b(Dist|Tal)\b.*$/i, " ");              // remove ", Dist Buldhana" / "Tal Parnet ..."
  n = n.replace(/[,.]+/g, " ").replace(/\s+/g, " ").trim();
  return n || String(m || "").trim();
}
function stateOk(found, wanted) {
  const a = norm(found), b = norm(STATE_FIX[wanted] || wanted), c = norm(wanted);
  return a && (a === b || a === c || a.includes(b) || b.includes(a) || a.includes(c) || c.includes(a));
}
function km(lat1, lon1, lat2, lon2) {
  const R = 6371, t = (x) => x * Math.PI / 180;
  const dLat = t(lat2 - lat1), dLon = t(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(t(lat1)) * Math.cos(t(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// how alike two names are (0 to 1) - allows small spelling differences
function sim(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}
// FIX 3: does the found name look like the market name?
function nameMatch(found, wanted) {
  const f = norm(found), w = norm(wanted);
  if (!f || !w) return false;
  return f === w || f.startsWith(w) || (f.length >= 4 && w.startsWith(f)) || sim(found, wanted) >= 0.8;
}

// FIX 2: reject hospitals, colleges, roads, offices etc.
const BAD_KEYS = new Set(["highway", "healthcare", "office", "shop", "craft", "education", "building", "natural", "man_made", "waterway", "leisure", "tourism", "emergency", "power"]);
const BAD_VALUES = new Set(["hospital", "clinic", "doctors", "pharmacy", "dentist", "college", "university", "school", "kindergarten", "bus_station", "bus_stop", "police", "place_of_worship", "townhall", "bank", "atm", "parking", "fuel", "cinema", "toilets", "social_facility", "community_centre", "courthouse", "post_office", "fire_station", "research_institute", "bakery"]);
const BAD_NAME = /(hospital|\bphc\b|\bchc\b|sub ?centre|dispensary|clinic|college|university|school|depot|bus stand|temple|church|mosque|godown|vfpck|blood bank|police|checkpost|health cent|medical|pond|reservoir|observatory|stadium|\bhill\b|vidyalaya|bakery|national park|sanctuary|quarters|housing board|forest)/i;const BAD_NAME_NONLATIN = /[^\x00-\x7F]/;
function isBad(p) {
  if (BAD_KEYS.has(p.osm_key)) return true;
  if (BAD_VALUES.has(p.osm_value)) return true;
  if (BAD_NAME.test(p.name || "")) return true;
  if (BAD_NAME_NONLATIN.test(p.name || "")) return true;
  return false;
}
function isGood(f) {
  const p = f.properties;
  return p.osm_key === "place" || p.osm_key === "boundary" || (p.osm_key === "amenity" && p.osm_value === "marketplace");
}
const SMALL_PLACE = new Set(["village", "hamlet", "locality", "suburb", "neighbourhood", "isolated_dwelling"]);
const COMPANY = /\b(pvt|ltd|co-?op|samati|samiti|utpann|utpanna|utappan|krushi|krishi|agro|society|company|producer|marketing)\b/i;

async function photon(q, placeOnly) {
  const u = "https://photon.komoot.io/api/?limit=10&q=" + encodeURIComponent(q) + (placeOnly ? "&osm_tag=place" : "");
  const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "LocalMart/1.0 (market price site)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  return (j.features || []).filter((f) => f.properties && f.properties.countrycode === "IN");
}

// returns { lat, lon, status, found_name, found_district }
async function locate(state, market) {
  const st = STATE_FIX[state] || state;
  const name = cleanName(market);
  const words = name.split(" ").filter(Boolean);
  if (!name || /[^\x00-\x7F]/.test(name) || words.length > 5 || (words.length > 3 && COMPANY.test(name))) return { status: "notfound" };

  const tries = [name + ", " + st, name + ", India"];
  const short = words.slice(0, 2).join(" ");
  if (short && short !== name) tries.push(short + ", " + st);

  const okCand = (f) => stateOk(f.properties.state, state) && !isBad(f.properties);
  let cands = [];
  // first: places only (towns, villages), so hospitals do not come first
  for (let i = 0; i < tries.length && !cands.length; i++) {
    if (i > 0) await sleep(1100);
    const feats = await photon(tries[i], true);
    cands = feats.filter(okCand);
  }
  // last chance: normal search
  if (!cands.length) {
    await sleep(1100);
    const feats = await photon(tries[0], false);
    cands = feats.filter(okCand);
  }
  if (!cands.length) return { status: "notfound" };

  const places = cands.filter(isGood);
  const matched = (places.length ? places : cands).find((f) => nameMatch(f.properties.name, name));
  const pick = matched || places[0] || cands[0];
  const exact = matched && norm(pick.properties.name) === norm(name);
  let status = matched && (isGood(pick) || exact) ? "ok" : "check";

  const [lon0, lat0] = pick.geometry.coordinates;
  if (status === "ok" && SMALL_PLACE.has(pick.properties.osm_value)) {
    const same = places.filter((f) => norm(f.properties.name) === norm(pick.properties.name));
    if (same.some((f) => km(lat0, lon0, f.geometry.coordinates[1], f.geometry.coordinates[0]) > 30)) status = "check";
  }
  const p = pick.properties;
  return { lat: lat0, lon: lon0, status, found_name: [p.name, p.county, p.state].filter(Boolean).join(", ").slice(0, 200), found_district: String(p.county || p.district || p.city || "").slice(0, 80) };
}

// returns { lat, lon, status, found_name, found_district }
async function locate(state, market) {
  const st = STATE_FIX[state] || state;
  const name = cleanName(market);
  const words = name.split(" ").filter(Boolean);
  // Hindi/Tamil names, or long company names: skip (fix by hand)
  if (!name || /[^\x00-\x7F]/.test(name) || words.length > 5 || (words.length > 3 && COMPANY.test(name))) return { status: "notfound" };

  // FIX 4: several search tries for hard names
  const tries = [name + ", " + st, name + ", India"];
  const short = words.slice(0, 2).join(" ");
  if (short && short !== name) tries.push(short + ", " + st);

   const okCand = (f) => stateOk(f.properties.state, state) && !isBad(f.properties);
  let cands = [];
  for (let i = 0; i < tries.length && !cands.length; i++) {
    if (i > 0) await sleep(1100);
    const feats = await photon(tries[i], true);
    cands = feats.filter(okCand);
  }
  if (!cands.length) {
    await sleep(1100);
    const feats = await photon(tries[0], false);
    cands = feats.filter(okCand);
  }
  if (!cands.length) return { status: "notfound" };

  const places = cands.filter(isGood);
  const matched = (places.length ? places : cands).find((f) => nameMatch(f.properties.name, name));
  const pick = matched || places[0] || cands[0];
   const exact = matched && norm(pick.properties.name) === norm(name);
  let status = matched && (isGood(pick) || exact) ? "ok" : "check";

  // small villages with the same name far apart = doubtful (towns and cities are trusted)
  const [lon0, lat0] = pick.geometry.coordinates;
  if (status === "ok" && SMALL_PLACE.has(pick.properties.osm_value)) {
    const same = places.filter((f) => norm(f.properties.name) === norm(pick.properties.name));
    if (same.some((f) => km(lat0, lon0, f.geometry.coordinates[1], f.geometry.coordinates[0]) > 30)) status = "check";
  }
  const p = pick.properties;
  return { lat: lat0, lon: lon0, status, found_name: [p.name, p.county, p.state].filter(Boolean).join(", ").slice(0, 200), found_district: String(p.county || p.district || p.city || "").slice(0, 80) };
}

const geo = { running: false, started: null, finished: null, done: 0, total: 0, errors: 0, lastError: null, stoppedEarly: false, sameSpotFlagged: 0 };

async function geocodeAll(redoStatus) {
  geo.running = true; geo.started = new Date().toISOString(); geo.finished = null; geo.done = 0; geo.errors = 0; geo.lastError = null; geo.stoppedEarly = false; geo.sameSpotFlagged = 0;
  try {
    const wanted = redoStatus === "check" ? "('check','notfound')" : "('new')";
    const [rows] = await pool.query("SELECT state, market FROM markets WHERE status IN " + wanted + " ORDER BY state, market");
    geo.total = rows.length;
    let consecutive = 0;
    for (const r of rows) {
      try {
        const x = await locate(r.state, r.market);
        await pool.query(
          "UPDATE markets SET lat = ?, lon = ?, status = ?, found_name = ?, found_district = ? WHERE state = ? AND market = ? AND status <> 'verified'",
          [x.lat == null ? null : x.lat, x.lon == null ? null : x.lon, x.status, x.found_name || null, x.found_district || null, r.state, r.market]
        );
        consecutive = 0;
      } catch (e) {
        geo.errors++; geo.lastError = r.market + ": " + e.message + (e.cause ? " / " + (e.cause.code || e.cause.message) : "");
        consecutive++;
        if (consecutive >= 15) { geo.stoppedEarly = true; break; }
        await sleep(3000);
      }
      geo.done++;
      await sleep(1200);
    }
    // FIX 5: same exact spot for 5 or more different markets = doubtful
    if (!geo.stoppedEarly) {
      const [resu] = await pool.query(
        "UPDATE markets SET status = 'check' WHERE status = 'ok' AND CONCAT(lat, ',', lon) IN (SELECT k FROM (SELECT CONCAT(lat, ',', lon) AS k FROM markets WHERE lat IS NOT NULL GROUP BY lat, lon HAVING COUNT(*) >= 5) t)"
      );
      geo.sameSpotFlagged = (resu && resu.affectedRows) || 0;
    }
  } catch (e) {
    geo.lastError = e.message;
  } finally {
    geo.running = false; geo.finished = new Date().toISOString();
  }
}

// Start finding locations:  /api/markets/geocode?secret=YOUR_SECRET   (add &redo=check to retry doubtful ones)
router.get("/geocode", (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  if (geo.running) return res.json({ ok: true, message: "Already running" });
  geocodeAll(req.query.redo).catch(() => {});
  res.json({ ok: true, message: "Started. It takes about 40 minutes. Open /api/markets/geo-status?secret=... to see progress" });
});

// Progress:  /api/markets/geo-status?secret=YOUR_SECRET
router.get("/geo-status", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [byStatus] = await pool.query("SELECT status, COUNT(*) AS n FROM markets GROUP BY status");
    res.json({ geo, byStatus });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Doubtful markets with map links:  /api/markets/check-list?secret=YOUR_SECRET
router.get("/check-list", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [rows] = await pool.query("SELECT state, market, status, lat, lon, found_name FROM markets WHERE status IN ('check','notfound') ORDER BY state, market");
    res.json({
      count: rows.length,
      markets: rows.map((r) => ({
        state: r.state, market: r.market, status: r.status, found: r.found_name,
        map: r.lat == null ? "https://www.google.com/maps/search/" + encodeURIComponent(r.market + ", " + r.state) : "https://www.google.com/maps/search/?api=1&query=" + r.lat + "," + r.lon
      }))
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// TEST link: shows what the server sees for one market
router.get("/test", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const state = String(req.query.state || "");
    const market = String(req.query.market || "");
    const name = cleanName(market);
    const q = name + ", " + (STATE_FIX[state] || state);
    const feats = await photon(q, true);
    const rows = feats.map((f) => ({
      name: f.properties.name,
      state: f.properties.state,
      key: f.properties.osm_key,
      value: f.properties.osm_value,
      stateOk: stateOk(f.properties.state, state),
      bad: isBad(f.properties)
    }));
    const result = await locate(state, market);
    res.json({ cleaned: name, query: q, photonCount: feats.length, rows, result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// Clear the 4 wrong repeated pins (only status "check" at these exact spots)
router.get("/clear-wrong-pins", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const spots = [
      [28.857755, 78.671956],
      [11.460719, 76.718316],
      [22.927855, 81.172609],
      [23.364243, 87.943892]
    ];
    let cleared = 0;
    for (const s of spots) {
      const [r] = await pool.query(
        "UPDATE markets SET lat = NULL, lon = NULL, status = 'notfound', found_name = NULL, found_district = NULL WHERE status = 'check' AND lat = ? AND lon = ?",
        [s[0], s[1]]
      );
      cleared += (r && r.affectedRows) || 0;
    }
    res.json({ ok: true, cleared });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// Mark correct "check" markets as ok (safe rule)
router.get("/approve-check", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [rows] = await pool.query("SELECT state, market, lat, lon, found_name FROM markets WHERE status = 'check' AND lat IS NOT NULL AND found_name IS NOT NULL");
    const [spots] = await pool.query("SELECT lat, lon, COUNT(*) AS n FROM markets WHERE lat IS NOT NULL GROUP BY lat, lon");
    const count = {};
    spots.forEach((s) => { count[Number(s.lat) + "," + Number(s.lon)] = s.n; });
    let approved = 0, skipped = 0;
    for (const r of rows) {
      const parts = String(r.found_name).split(",").map((x) => x.trim());
      const foundName = parts[0];
      const foundState = parts[parts.length - 1];
      const n = count[Number(r.lat) + "," + Number(r.lon)] || 0;
      if (norm(foundName) === norm(cleanName(r.market)) && stateOk(foundState, r.state) && n < 5) {
        await pool.query("UPDATE markets SET status = 'ok' WHERE state = ? AND market = ? AND status = 'check'", [r.state, r.market]);
        approved++;
      } else {
        skipped++;
      }
    }
    res.json({ ok: true, approved, skipped });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// Count how many doubtful markets have prices
router.get("/need-fix", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [rows] = await pool.query(
      "SELECT m.state, m.market, m.status, COUNT(*) AS price_rows FROM markets m JOIN crop_prices c ON c.state = m.state AND c.market = m.market WHERE m.status IN ('check','notfound') GROUP BY m.state, m.market, m.status ORDER BY price_rows DESC"
    );
    res.json({ with_prices: rows.length, markets: rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// Second try with Nominatim (only notfound markets)
const nom = { running: false, done: 0, total: 0, found: 0, errors: 0, lastError: null };

async function nominatim(q) {
  const u = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&countrycodes=in&q=" + encodeURIComponent(q);
  const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "LocalMart/1.0 (market price site)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function nominatimAll() {
  nom.running = true; nom.done = 0; nom.found = 0; nom.errors = 0; nom.lastError = null;
  try {
    const [rows] = await pool.query("SELECT state, market FROM markets WHERE status = 'notfound' ORDER BY state, market");
    nom.total = rows.length;
    for (const r of rows) {
      try {
        const name = cleanName(r.market);
        const words = name.split(" ").filter(Boolean);
        const skip = !name || /[^\x00-\x7F]/.test(name) || words.length > 5 || (words.length > 3 && COMPANY.test(name));
        if (!skip) {
          const st = STATE_FIX[r.state] || r.state;
          const list = await nominatim(name + ", " + st + ", India");
          const hit = list.find((x) => {
            const a = x.address || {};
            const p = { osm_key: x.category || x.class, osm_value: x.type, name: x.name || "" };
            const good = p.osm_key === "place" || p.osm_key === "boundary" || (p.osm_key === "amenity" && p.osm_value === "marketplace");
            return good && !isBad(p) && stateOk(a.state, r.state);
          });
          if (hit) {
            const a = hit.address || {};
            const dist = String(a.county || a.state_district || "").slice(0, 80);
            const fname = [hit.name, dist, a.state].filter(Boolean).join(", ").slice(0, 200);
            await pool.query(
              "UPDATE markets SET lat = ?, lon = ?, status = 'check', found_name = ?, found_district = ? WHERE state = ? AND market = ? AND status = 'notfound'",
              [Number(hit.lat), Number(hit.lon), fname, dist, r.state, r.market]
            );
            nom.found++;
          }
          await sleep(1200);
        }
      } catch (e) {
        nom.errors++; nom.lastError = r.market + ": " + e.message;
        await sleep(3000);
      }
      nom.done++;
    }
  } catch (e) {
    nom.lastError = e.message;
  } finally {
    nom.running = false;
  }
}

// Start:  /api/markets/nominatim?secret=YOUR_SECRET
router.get("/nominatim", (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  if (nom.running) return res.json({ ok: true, message: "Already running" });
  nominatimAll().catch(() => {});
  res.json({ ok: true, message: "Started. About 5 minutes. Open /api/markets/nominatim-status?secret=..." });
});

// Progress:  /api/markets/nominatim-status?secret=YOUR_SECRET
router.get("/nominatim-status", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [byStatus] = await pool.query("SELECT status, COUNT(*) AS n FROM markets GROUP BY status");
    res.json({ nom, byStatus });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// Save 17 pins by hand (status verified). Run once.
router.get("/save-pins", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  const pins = [
    ["Tamil Nadu", "Jameenrayapettai(Uzhavar Sandhai )", 12.9488876, 80.1556819],
    ["Tamil Nadu", "Chengalpet(Uzhavar Sandhai )", 12.6819372, 79.9888413],
    ["Chattisgarh", "Tiphra", 22.062065, 82.1330948],
    ["Punjab", "Quadian", 31.819064, 75.3791096],
    ["Tripura", "Gondatwisa", 23.6089757, 91.8173266],
    ["Tamil Nadu", "Tamarainagar(Uzhavar Sandhai )", 12.2202858, 79.0602684],
    ["Odisha", "Khariar Road", 20.8968392, 82.5104655],
    ["Keralam", "Broadway market Market", 9.9798449, 76.2776792],
    ["Tamil Nadu", "Naravarikuppam(Uzhavar Sandhai )", 13.1956891, 80.1840515],
    ["Tamil Nadu", "Tiruthuraipoondi(Uzhavar Sandhai )", 10.5426325, 79.6513096],
    ["Karnataka", "Binny Mill (FF&V) Bengaluru", 12.9688076, 77.5706314],
    ["Haryana", "Ch. Dadri", 28.5834782, 76.2681495],
    ["Tamil Nadu", "Keelpennathur(Uzhavar Sandhai )", 12.250494, 79.2196979],
    ["Tripura", "Pabiacherra", 24.1589066, 92.0388937],
    ["West Bengal", "Sheoraphuly", 22.7672523, 88.3343498],
    ["Himachal Pradesh", "SMY Rohroo", 31.1946204, 77.7484336],
    ["Tamil Nadu", "Jeyankondam (Uzhavar Sandhai )", 11.2217883, 79.3777465]
  ];
  try {
    let saved = 0;
    const missed = [];
    for (const p of pins) {
      const [r] = await pool.query(
        "UPDATE markets SET lat = ?, lon = ?, status = 'verified', found_name = 'manual (Google Maps)' WHERE state = ? AND market = ?",
        [p[2], p[3], p[0], p[1]]
      );
      if (r && r.affectedRows) saved++; else missed.push(p[1]);
    }
    res.json({ ok: true, saved, missed });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// Approve more "check" markets (looser safe rule). Without &apply=1 it only shows the list.
router.get("/approve-loose", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const [rows] = await pool.query("SELECT state, market, lat, lon, found_name FROM markets WHERE status = 'check' AND lat IS NOT NULL AND found_name IS NOT NULL");
    const [spots] = await pool.query("SELECT lat, lon, COUNT(*) AS n FROM markets WHERE lat IS NOT NULL GROUP BY lat, lon");
    const count = {};
    spots.forEach((s) => { count[Number(s.lat) + "," + Number(s.lon)] = s.n; });
    const apply = req.query.apply === "1";
    const list = [];
    for (const r of rows) {
      const parts = String(r.found_name).split(",").map((x) => x.trim());
      const foundName = parts[0];
      const foundState = parts[parts.length - 1];
      const n = count[Number(r.lat) + "," + Number(r.lon)] || 0;
      if (sim(foundName, cleanName(r.market)) >= 0.8 && stateOk(foundState, r.state) && n < 5) {
        list.push(r.market + " -> " + foundName);
        if (apply) await pool.query("UPDATE markets SET status = 'ok' WHERE state = ? AND market = ? AND status = 'check'", [r.state, r.market]);
      }
    }
    res.json({ applied: apply, count: list.length, list });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// Final cleanup: correct "check" -> ok, wrong "check" -> notfound. Run once.
router.get("/final-cleanup", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  const good = [
    ["Uttarakhand", "Dehradoon"],
    ["Keralam", "ARWM Muvattupuzha"],
    ["Keralam", "Aralamoodu Market"],
    ["Maharashtra", "APMC Anajngaon"],
    ["Maharashtra", "APMC Kille Dharur"],
    ["Maharashtra", "APMC Pune"],
    ["Maharashtra", "Pune(Khadiki)"],
    ["Maharashtra", "Pune(Manjri)"],
    ["Maharashtra", "Pune(Moshi)"],
    ["Maharashtra", "Pune(Pimpri)"],
    ["Odisha", "Balasore"],
    ["Uttar Pradesh", "Kayamganj"],
    ["Uttar Pradesh", "Bachranwa"],
    ["Uttar Pradesh", "Tanda Akbarpur"],
    ["Uttar Pradesh", "Chandoli"],
    ["Uttar Pradesh", "Rupaidiha"],
    ["Madhya Pradesh", "Gadakota"],
    ["Rajasthan", "Sriganganagar (F&V)"],
    ["Rajasthan", "Sriganganagar (Grain)"]
  ];
  const wrong = [
    ["Tamil Nadu", "Thiruchengodu RM"],
    ["Tamil Nadu", "Kangayam(Uzhavar Sandhai )"],
    ["Tamil Nadu", "Thirukoilur RM"],
    ["Tamil Nadu", "A.Jattihalli(Uzhavar Sandhai )"],
    ["Tamil Nadu", "Perampet(Uzhavar Sandhai)"],
    ["Haryana", "Farukh Nagar"],
    ["Karnataka", "K.R. Pet"],
    ["Maharashtra", "APMC Bhusaval"],
    ["Maharashtra", "APMC Lasur Station"],
    ["Maharashtra", "APMC Pimpalgaon Baswant"],
    ["Maharashtra", "Pimpalgaon Baswant(Saykheda)"],
    ["Maharashtra", "Prasanna Krushi Market, Tal Parnet, Dist Ahilyanagar"],
    ["Maharashtra", "Shree Sairaj Krushi Market, Dist Ahilyanagar"],
    ["Maharashtra", "Yashika Agro Marketing, Tal Bhusawal, Jalgaon"],
    ["Odisha", "Pandkital"],
    ["Odisha", "Damana Hat"],
    ["Odisha", "Saraskana"],
    ["Uttar Pradesh", "Khandhla"],
    ["Uttar Pradesh", "Sikarpur"],
    ["Uttar Pradesh", "Ahirora"],
    ["Uttar Pradesh", "Sehjanwa"],
    ["Telangana", "Weekly Market Area,RBZ"],
    ["Punjab", "Ferozepur Cantt."],
    ["Punjab", "Noor Mehal"],
    ["Andhra Pradesh", "Thiruchanur"],
    ["Andaman and Nicobar", "Bathubasti Vegetable Market"],
    ["Gujarat", "The Agricultural Produce Market Committee-Amreli"],
    ["Himachal Pradesh", "SMY Takarla"],
    ["Himachal Pradesh", "PMY Kather Solan"],
    ["Rajasthan", "Barisadri"],
    ["Rajasthan", "Madanganj Kishangarh"],
    ["Madhya Pradesh", "A lot"],
    ["Madhya Pradesh", "Amarwda"],
    ["Madhya Pradesh", "Bherunda (Nasrullaganj)"],
    ["Madhya Pradesh", "Harsood"],
    ["Keralam", "Kovilnada  VFPCK Market"],
    ["Keralam", "Parakkodu Market"],
    ["Keralam", "Kaithepalam VFPCK Market"],
    ["Keralam", "Kattampak  VFPCK Market"],
    ["Keralam", "Elamkur  VFPCK Market"],
    ["Keralam", "Neezhoor VFPCK Market"],
    ["Keralam", "Pappanchani VFPCK Market"],
    ["Keralam", "Nedungapra  VFPCK Market"]
  ];
  try {
    let approved = 0, cleared = 0;
    const missed = [];
    for (const g of good) {
      const [r] = await pool.query("UPDATE markets SET status = 'ok' WHERE state = ? AND market = ? AND status = 'check'", g);
      if (r && r.affectedRows) approved++; else missed.push(g[1]);
    }
    for (const w of wrong) {
      const [r] = await pool.query("UPDATE markets SET lat = NULL, lon = NULL, status = 'notfound', found_name = NULL, found_district = NULL WHERE state = ? AND market = ? AND status = 'check'", w);
      if (r && r.affectedRows) cleared++; else missed.push(w[1]);
    }
    res.json({ ok: true, approved, cleared, missed });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// Test one market:  /api/markets/test?secret=YOUR_SECRET&name=Panipat&state=Haryana
router.get("/test", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  const state = String(req.query.state || ""), market = String(req.query.name || "");
  try {
    const st = STATE_FIX[state] || state;
    const name = cleanName(market);
    const out = { state, market, cleaned: name, tries: [] };
    for (const placeOnly of [true, false]) {
      const q = name + ", " + st;
      const feats = await photon(q, placeOnly);
      out.tries.push({
        q, placeOnly, count: feats.length,
        results: feats.slice(0, 5).map((f) => ({
          name: f.properties.name, key: f.properties.osm_key, value: f.properties.osm_value,
          state: f.properties.state, stateOk: stateOk(f.properties.state, state), bad: isBad(f.properties)
        }))
      });
      await sleep(1100);
    }
    out.located = await locate(state, market);
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: e.message + (e.cause ? " / " + (e.cause.code || e.cause.message) : "") });
  }
});
// One-time cleanup:  /api/markets/cleanup?secret=YOUR_SECRET
router.get("/cleanup", async (req, res) => {
  if (!allowed(req)) return res.status(403).json({ error: "Not allowed" });
  try {
    const spots = [[28.857755, 78.671956], [22.927855, 81.172609], [11.460719, 76.718316], [23.364243, 87.943892]];
    let cleared = 0;
    for (const s of spots) {
      const [r] = await pool.query("UPDATE markets SET lat = NULL, lon = NULL, status = 'notfound', found_name = NULL WHERE status = 'check' AND lat = ? AND lon = ?", s);
      cleared += (r && r.affectedRows) || 0;
    }
    const [rows] = await pool.query("SELECT state, market, found_name FROM markets WHERE status = 'check' AND lat IS NOT NULL AND found_name IS NOT NULL");
    let madeOk = 0;
    for (const r of rows) {
      const parts = String(r.found_name).split(",").map((x) => x.trim());
      const first = parts[0], last = parts[parts.length - 1];
      const nm = cleanName(r.market);
      if ((norm(first) === norm(nm) || sim(first, nm) >= 0.85) && stateOk(last, r.state)) {
        await pool.query("UPDATE markets SET status = 'ok' WHERE state = ? AND market = ? AND status = 'check'", [r.state, r.market]);
        madeOk++;
      }
    }
    res.json({ cleared, madeOk });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
module.exports = router;
