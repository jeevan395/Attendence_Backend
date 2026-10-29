// public/session-guard.js
// Add this to EVERY employee page (employee-home, sales, invoice-queue, employee-stats):
//   <script src="session-guard.js"></script>   (just before </body>)
//
// It does 2 things on every page:
//  1. Heartbeat: tells the server "I'm still here" every 1 minute.
//  2. Auto-logout after 5 minutes with no touch/click/key/scroll.
//     Works on phones too: if the screen was off, the idle time is checked
//     the moment the app comes back.

(function () {
  if (window.__sessionGuardLoaded) return;
  window.__sessionGuardLoaded = true;

  // Uses the same address the page was opened on (works on old and new address)
  const API = window.location.origin;
  const INACTIVITY_LIMIT_MS = 5 * 60 * 1000; // 5 minutes
  const ACTIVITY_KEY = 'lastActivityTs';

  function getLogin() {
    try { return JSON.parse(localStorage.getItem('loginData') || '{}'); } catch (e) { return {}; }
  }

  const data = getLogin();
  if (!data.emp_id || data.role === 'Owner') return; // employees only

  // Time of this login. Old activity from a previous login must not count.
  const loginTs = Date.parse(data.login_time) || 0;

  function lastActivityTs() {
    const stored = Number(localStorage.getItem(ACTIVITY_KEY)) || 0;
    return Math.max(stored, loginTs) || Date.now();
  }

  // ---------- logout helpers ----------
  let loggingOut = false;

  function clearAndGoLogin() {
    try {
      localStorage.removeItem('loginData');
      localStorage.removeItem(ACTIVITY_KEY);
    } catch (e) {}
    window.location.href = 'index.html';
  }

  function autoLogout() {
    if (loggingOut) return;
    loggingOut = true;
    // Even if the server is slow/asleep, still send the user to the login page.
    setTimeout(clearAndGoLogin, 4000);
    fetch(API + '/api/stock/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emp_id: data.emp_id }),
      keepalive: true
    }).then(clearAndGoLogin).catch(clearAndGoLogin);
  }

  // ---------- inactivity ----------
  let lastWrite = 0;
  function markActivity() {
    const now = Date.now();
    if (now - lastWrite < 1000) return; // save at most once per second
    lastWrite = now;
    try { localStorage.setItem(ACTIVITY_KEY, String(now)); } catch (e) {}
  }

  function checkInactivity() {
    if (loggingOut) return true;
    if (Date.now() - lastActivityTs() >= INACTIVITY_LIMIT_MS) {
      autoLogout();
      return true;
    }
    return false;
  }

  ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click', 'wheel']
    .forEach(evt => document.addEventListener(evt, markActivity, { passive: true }));

  // ---------- heartbeat ----------
  function sendPing() {
    if (loggingOut) return;
    fetch(API + '/api/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emp_id: data.emp_id })
    })
      .then(r => r.json())
      .then(j => {
        // Server says this employee is no longer logged in -> go to login page.
        if (j && j.logged_in === false) clearAndGoLogin();
      })
      .catch(() => {});
  }

  // Check right away (covers a phone page that was asleep / reloaded).
  if (!checkInactivity()) sendPing();

  setInterval(sendPing, 60 * 1000);
  setInterval(checkInactivity, 10 * 1000);

  // Phone screen unlock / app switch back / back-forward cache restore
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !checkInactivity()) sendPing();
  });
  window.addEventListener('pageshow', () => { if (!checkInactivity()) sendPing(); });
})();
