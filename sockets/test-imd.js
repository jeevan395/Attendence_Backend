// test-imd.js
// Run on your Render server (or locally): node test-imd.js
// Checks if IMD official endpoints respond and shows the data format.

const URLS = [
  "https://mausam.imd.gov.in/api/warnings_district_api.php",
  "https://mausam.imd.gov.in/api/warnings_district_api.php?id=1",
  "https://mausam.imd.gov.in/api/api_5d_statewisedistricts_rf_forecast.php",
  "https://mausam.imd.gov.in/api/api_subDivisionWiseWarning.php"
];

(async function () {
  for (const url of URLS) {
    console.log("\n=== " + url);
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (LocalMart weather test)", "Accept": "application/json, */*" },
        signal: AbortSignal.timeout(20000)
      });
      const text = await r.text();
      console.log("Status:", r.status);
      console.log("Type:", r.headers.get("content-type"));
      console.log("Size:", text.length, "chars");
      console.log("Preview:", text.slice(0, 600));
      try {
        const j = JSON.parse(text);
        const first = Array.isArray(j) ? j[0] : j;
        console.log("JSON OK. Keys:", Object.keys(first || {}));
      } catch (e) {
        console.log("Not JSON");
      }
    } catch (e) {
      console.log("FAILED:", e && e.message);
    }
  }
})();
