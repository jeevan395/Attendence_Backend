// fetch-crops.js - ONE file. Put it in your project's main folder (next to server.js).
// Run on a computer in India:  node fetch-crops.js
// It gets prices from data.gov.in and saves them in your database.
// It uses the same .env as your website (DB_HOST, DB_USER... and DATA_GOV_API_KEY).
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const pool = require("../db/pool");

const KEY = process.env.DATA_GOV_API_KEY;
if (!KEY) { console.error("DATA_GOV_API_KEY is missing in your .env file"); process.exit(1); }

const API_URL = "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24";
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
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const hourIST = () => Number(new Date().toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }));
function addDays(s, n) { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const dmy = (s) => s.split("-").reverse().join("-");

async function fetchPage(name, iso, offset) {
  const u = new URL(API_URL);
  u.searchParams.set("api-key", KEY);
  u.searchParams.set("format", "json");
  u.searchParams.set("limit", "1000");
  u.searchParams.set("offset", String(offset));
  u.searchParams.set("filters[Commodity]", name);
  u.searchParams.set("filters[Arrival_Date]", dmy(iso));
  const r = await fetch(u, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error("govt site HTTP " + r.status);
  return r.json();
}
async function fetchAll(name, iso) {
  let all = [];
  for (let p = 0; p < 10; p++) {
    const j = await fetchPage(name, iso, p * 1000);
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

let busy = false;
async function runOnce() {
  if (busy) return;
  busy = true;
  console.log(new Date().toLocaleString() + " - starting");
  try {
    const today = todayIST();
    for (const crop of Object.keys(CROPS)) {
      let rows = 0;
      for (const name of CROPS[crop]) {
        for (const back of [0, 1, 2]) {
          const d = addDays(today, -back);
          try {
            const recs = await fetchAll(name, d);
            rows += await saveDay(crop, d, recs);
          } catch (e) {
            console.error("  " + crop + " " + name + " " + d + ": " + e.message + (e.cause ? " (" + (e.cause.code || e.cause.message) + ")" : ""));
          }
          await sleep(300);
        }
      }
      console.log("  " + crop + ": " + rows + " market rows saved");
    }
  } finally { busy = false; }
  console.log("done. Keep this window open; it repeats every 10 minutes.");
}

runOnce();
setInterval(() => { const h = hourIST(); if (h >= 6 && h < 21) runOnce(); }, 10 * 60 * 1000);
