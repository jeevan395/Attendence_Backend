// routes/weather.js
// Reads NDMA Sachet RSS (IMD + state alerts) and serves state-wise rain alerts.
// GET /api/weather/alerts
const express = require("express");
const router = express.Router();

const FEED = "https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml";
const REFRESH_MS = 10 * 60 * 1000; // refresh every 10 minutes
const LEVELS = ["N", "L", "M", "H"];

// Issuing office (text inside brackets in <author>) -> state name used by the page map
const OFFICE_STATE = {
  "imd chennai": "Tamil Nadu",
  "imd goa": "Goa",
  "imd ahmedabad": "Gujarat",
  "imd bengaluru": "Karnataka",
  "imd thiruvananthapuram": "Kerala",
  "imd visakhapatnam": "Andhra Pradesh",
  "andhra pradesh sdma": "Andhra Pradesh",
  "imd amaravati": "Andhra Pradesh",
  "imd hyderabad": "Telangana",
  "imd mumbai": "Maharashtra",
  "imd nagpur": "Maharashtra",
  "imd dehradun": "Uttarakhand",
  "imd kolkata": "West Bengal",
  "imd guwahati": "Assam",
  "imd raipur": "Chhattisgarh",
  "imd bhubaneswar": "Odisha",
  "imd jaipur": "Rajasthan",
  "imd lucknow": "Uttar Pradesh",
  "imd bhopal": "Madhya Pradesh",
  "imd patna": "Bihar",
  "imd ranchi": "Jharkhand",
  "imd shimla": "Himachal Pradesh",
  "imd srinagar": "Jammu and Kashmir"
};

let cache = { at: 0, data: null };
let busy = null;

function decode(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}
function tag(block, name) {
  const m = block.match(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">"));
  return m ? decode(m[1]) : "";
}

// Rain level from the alert text (English + a few Indian languages)
function levelOf(text) {
  const t = text.toLowerCase();
  // Telugu cyclone / very heavy / heavy
  if (/తుపాన్|తుఫాన్|తుఫాను|తుపాను/.test(text)) return "H";
  if (/అత్యంత భారీ|అతిభారీ|అతి భారీ|భారీ/.test(text)) return "H";
  if (/very heavy|extremely heavy|heavy|cyclone/.test(t)) return "H";
  if (/भारी|मुसळधार|ভারী|ಭಾರಿ|ಭಾರೀ/.test(text)) return "H";
  if (/moderate|मध्यम|মাঝারি|ಮಧ್ಯಮ/.test(t + text)) return "M";
  // lightning-only or light rain
  return "L";
}

function isOceanWave(text) {
  return /అలలు|wave|swell/i.test(text) && !/rain|వర్ష/i.test(text);
}

function expiryHours(text, cyclone) {
  if (cyclone) return 24;
  if (/24 hours|24 घंटो|24 घंटे/i.test(text)) return 24;
  return 6;
}

function districtsOf(title) {
  const m = title.match(
    /\b(?:over|in)\s+([A-Z][A-Za-z ,&\-]+?)(?:\s+(?:districts?|in next|during|of [A-Z]|talukas?)|\s*-|\.|$)/
  );
  if (!m) return [];
  return m[1].split(/,| and /).map(function (x) { return x.trim(); })
    .filter(function (x) { return x && x.length < 40; }).slice(0, 15);
}

function parseFeed(xml, now) {
  now = now || Date.now();
  const items = xml.split("<item>").slice(1).map(function (b) { return b.split("</item>")[0]; });
  const states = {};
  function add(state, it) {
    const s = states[state] || (states[state] = { level: "N", districts: [], headline: "", office: "", issued: null, count: 0, cyclone: false, _best: -1 });
    s.count++;
    const rank = LEVELS.indexOf(it.level);
    if (rank > s._best || (rank === s._best && it.time > new Date(s.issued || 0).getTime())) {
      s._best = rank; s.level = it.level; s.headline = it.title; s.office = it.office; s.issued = new Date(it.time).toISOString();
    }
    if (it.cyclone) s.cyclone = true;
    if (rank >= 1) it.districts.forEach(function (d) { if (s.districts.indexOf(d) < 0) s.districts.push(d); });
  }
  items.forEach(function (b) {
    const title = tag(b, "title");
    const author = tag(b, "author");
    const time = Date.parse(tag(b, "pubDate"));
    if (!title || isNaN(time)) return;
    const om = author.match(/\(([^)]+)\)/);
    const office = om ? om[1].trim() : "";
    if (/incois/i.test(office) && isOceanWave(title)) return; // sea-wave alerts are not rain
    if (isOceanWave(title)) return;
    const cyclone = /తుపాన్|తుఫాన్|తుఫాను|తుపాను|cyclone/i.test(title);
    if (now - time > expiryHours(title, cyclone) * 3600 * 1000) return; // old alert
    const state = OFFICE_STATE[office.toLowerCase()];
    if (!state) return;
    const it = { title: title, office: office, time: time, level: levelOf(title), cyclone: cyclone, districts: districtsOf(title) };
    add(state, it);
    if (/pondicherry|puducherry/i.test(title) && state !== "Puducherry") add("Puducherry", it);
  });
  Object.keys(states).forEach(function (k) { delete states[k]._best; });
  return states;
}

async function refresh() {
  if (busy) return busy;
  busy = (async function () {
    try {
      const r = await fetch(FEED, {
        headers: { "User-Agent": "Mozilla/5.0 (LocalMart weather)", "Accept": "application/rss+xml, application/xml, text/xml, */*" },
        signal: AbortSignal.timeout(20000)
      });
      if (!r.ok) throw new Error("feed status " + r.status);
      const xml = await r.text();
      cache = { at: Date.now(), data: { ok: true, updated: new Date().toISOString(), states: parseFeed(xml) } };
    } catch (e) {
      console.error("weather refresh error:", e && e.message);
      if (!cache.data) cache = { at: Date.now() - REFRESH_MS + 60 * 1000, data: { ok: false, updated: null, states: {} } };
    } finally {
      busy = null;
    }
  })();
  return busy;
}

router.get("/alerts", async (req, res) => {
  try {
    const stale = Date.now() - cache.at > REFRESH_MS;
    if (!cache.data) await refresh();
    else if (stale) refresh(); // update in background, answer with the old copy now
    res.set("Cache-Control", "public, max-age=120");
    res.json(cache.data);
  } catch (e) {
    console.error("weather alerts error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

router.parseFeed = parseFeed; // for testing
module.exports = router;
