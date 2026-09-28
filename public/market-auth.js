(function () {
  var API = '/api/marketplace/';
  var TOKEN_KEY = 'lm_token', NAME_KEY = 'lm_name', SEEN_KEY = 'lm_seen';
  var mem = {};
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] || null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } }
  function del(k) { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
  function $(id) { return document.getElementById(id); }
  function esc(s) { var d = document.createElement('div'); d.textContent = String(s == null ? '' : s); return d.innerHTML; }

  var origFetch = window.fetch.bind(window);
  var gate, tab = 'create';

  function apiPath(input) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/marketplace/') !== 0 && url.indexOf(location.origin + '/api/marketplace/') !== 0) return null;
    return url.split('?')[0];
  }

  // Adds the login token to every marketplace API call automatically
  window.fetch = function (input, init) {
    var path = apiPath(input);
    if (!path || /\/(login|register)$/.test(path)) return origFetch(input, init);
    var t = get(TOKEN_KEY);
    if (t) {
      init = init || {};
      init.headers = Object.assign({}, init.headers || {}, { Authorization: 'Bearer ' + t });
    }
    return origFetch(input, init).then(function (res) {
      if (res.status === 401 && get(TOKEN_KEY)) sessionEnded('Your 3 days are up. Please log in again.');
      return res;
    });
  };

  var CSS =
    '.ma-gate{position:fixed;inset:0;z-index:10000;background:rgba(15,17,17,.75);display:none;align-items:center;justify-content:center;padding:20px;overflow-y:auto;font-family:"Work Sans",sans-serif}' +
    '.ma-gate.open{display:flex}' +
    '.ma-sheet{width:100%;max-width:400px;background:#fff;border-radius:16px;padding:28px 26px 22px;color:#0F1111}' +
    '.ma-sheet h2{font-size:21px;font-weight:700;margin:0 0 4px}' +
    '.ma-sub{font-size:13.5px;color:#565959;margin:0 0 16px}' +
    '.ma-warn{color:#8a5208;background:#fff1dc;padding:8px 12px;border-radius:8px}' +
    '.ma-tabs{display:flex;background:#f0f2f2;border-radius:10px;padding:3px;gap:3px;margin-bottom:14px}' +
    '.ma-tabs button{flex:1;border:0;background:transparent;border-radius:8px;padding:8px;font:inherit;font-weight:600;font-size:13.5px;color:#565959;cursor:pointer}' +
    '.ma-tabs button.on{background:#fff;color:#0F1111;box-shadow:0 0 0 1px #E3E6E6}' +
    '.ma-f{margin-bottom:12px}' +
    '.ma-f label{display:block;font-size:12.5px;font-weight:600;color:#565959;margin-bottom:5px}' +
    '.ma-f input{width:100%;padding:10px 12px;border:1.5px solid #E3E6E6;border-radius:9px;font:inherit;font-size:14.5px;background:#f9fafa;color:#111}' +
    '.ma-f input:focus{outline:0;border-color:var(--orange,#F08804);background:#fff}' +
    '.ma-f.bad input{border-color:#c2331f;background:#fdeceb}' +
    '.ma-e{display:none;color:#c2331f;font-size:12px;margin-top:5px}' +
    '.ma-f.bad .ma-e{display:block}' +
    '.ma-pw{position:relative}' +
    '.ma-pw button{position:absolute;right:8px;top:50%;transform:translateY(-50%);border:0;background:none;color:#565959;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}' +
    '.ma-go{width:100%;margin-top:4px;background:var(--orange,#F08804);color:#111;border:1px solid var(--orange-dark,#C7620A);border-radius:22px;padding:12px;font:inherit;font-weight:700;font-size:14.5px;cursor:pointer}' +
    '.ma-go:disabled{opacity:.6;cursor:default}' +
    '.ma-fine{font-size:12px;color:#565959;text-align:center;margin:12px 0 0}' +
    '.ma-user{display:flex;align-items:center;gap:10px;white-space:nowrap;font-size:13px}' +
    '.ma-user button{background:none;border:1px solid rgba(255,255,255,.5);color:#fff;border-radius:16px;padding:5px 12px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}' +
    '.ma-back{background:none;border:0;padding:0 0 12px;font:inherit;font-size:13.5px;font-weight:600;color:#565959;cursor:pointer}' +
    '@media(max-width:560px){.ma-hi{display:none}}';

  var HTML =
    '<div class="ma-sheet" role="dialog" aria-modal="true" aria-labelledby="maTitle">' +
    '<button type="button" class="ma-back" id="maBack">\u2190 Back</button>' +
    '<h2 id="maTitle">Welcome to LocalMart</h2>' +
    '<p class="ma-sub" id="maSub"></p>' +
    '<div class="ma-tabs" id="maTabs"><button type="button" data-t="create">Create account</button><button type="button" data-t="login">Log in</button></div>' +
    '<div class="ma-f" id="maFName"><label for="maName">Name</label><input id="maName" type="text" autocomplete="name"><div class="ma-e" id="maEName"></div></div>' +
    '<div class="ma-f" id="maFMob"><label for="maMob">Mobile number</label><input id="maMob" type="tel" inputmode="numeric" maxlength="12" placeholder="10-digit number" autocomplete="tel"><div class="ma-e" id="maEMob"></div></div>' +
    '<div class="ma-f" id="maFPw"><label for="maPw">Password</label><div class="ma-pw"><input id="maPw" type="password" autocomplete="off"><button type="button" id="maShow">Show</button></div><div class="ma-e" id="maEPw"></div></div>' +
    '<button type="button" class="ma-go" id="maGo"></button>' +
    '<p class="ma-fine">You will stay logged in on this device for 3 days unless you log out.</p>' +
    '</div>';

  var FIELDS = { name: ['maFName', 'maEName'], mobile: ['maFMob', 'maEMob'], password: ['maFPw', 'maEPw'] };

  function clearErrors() {
    Object.keys(FIELDS).forEach(function (k) { $(FIELDS[k][0]).classList.remove('bad'); });
  }
  function fail(field, msg) {
    var f = FIELDS[field] || FIELDS.password;
    $(f[0]).classList.add('bad');
    $(f[1]).textContent = msg;
  }
  function mobileError(m) {
    if (!m) return 'Enter your mobile number';
    if (!/^[0-9]+$/.test(m)) return 'Mobile number can only contain digits';
    if (m.length < 10) return 'Only ' + m.length + ' digits entered. It needs exactly 10.';
    if (m.length > 10) return m.length + ' digits entered. Remove ' + (m.length - 10) + ' to make it 10.';
    return null;
  }

  function setTab(t) {
    tab = t;
    Array.prototype.forEach.call($('maTabs').children, function (b) { b.classList.toggle('on', b.getAttribute('data-t') === t); });
    $('maFName').style.display = t === 'create' ? 'block' : 'none';
    $('maGo').textContent = t === 'create' ? 'Create account' : 'Log in';
    $('maTitle').textContent = t === 'create' ? 'Welcome to LocalMart' : 'Welcome back';
    clearErrors();
  }

  function openGate(t, note) {
    setTab(t);
    $('maPw').value = '';
    var sub = $('maSub');
    if (note) { sub.textContent = note; sub.className = 'ma-sub ma-warn'; }
    else { sub.textContent = t === 'create' ? 'Create an account to continue.' : 'Log in to continue.'; sub.className = 'ma-sub'; }
    gate.classList.add('open');
  }
  function closeGate() { gate.classList.remove('open'); }

  function renderLogout() {
    var bar = document.querySelector('.topnav-inner');
    if (!bar) return;
    var el = $('maUser');
    if (!el) { el = document.createElement('div'); el.id = 'maUser'; el.className = 'ma-user'; bar.appendChild(el); }
    el.innerHTML = '<span class="ma-hi">Hi, ' + esc(get(NAME_KEY) || '') + '</span><button type="button" id="maLogout">Log out</button>';
    $('maLogout').onclick = logout;
  }
  function removeLogout() { var el = $('maUser'); if (el) el.remove(); }

  function sessionEnded(msg) {
    del(TOKEN_KEY); del(NAME_KEY);
    removeLogout();
    openGate('login', msg);
  }

  function logout() {
    var t = get(TOKEN_KEY);
    del(TOKEN_KEY); del(NAME_KEY);
    removeLogout();
    openGate('login', '');
    if (t) origFetch(API + 'logout', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }).catch(function () {});
  }

  function submit() {
    clearErrors();
    var name = $('maName').value.trim();
    var mobile = $('maMob').value.replace(/\s/g, '');
    var pw = $('maPw').value;
    var bad = false;
    if (tab === 'create' && !name) { fail('name', 'Enter your name'); bad = true; }
    var mErr = mobileError(mobile);
    if (mErr) { fail('mobile', mErr); bad = true; }
    if (!pw) { fail('password', 'Enter your password'); bad = true; }
    else if (tab === 'create' && pw.length < 6) { fail('password', 'Password needs at least 6 characters'); bad = true; }
    if (bad) return;

    var btn = $('maGo');
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Please wait...';
    var body = tab === 'create' ? { name: name, mobile: mobile, password: pw } : { mobile: mobile, password: pw };

    origFetch(API + (tab === 'create' ? 'register' : 'login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (!x.ok || !x.d.success) {
          if (x.d.field) fail(x.d.field, x.d.message);
          else fail('password', x.d.message || 'Something went wrong. Try again.');
          return;
        }
        set(TOKEN_KEY, x.d.token);
        set(NAME_KEY, x.d.name);
        set(SEEN_KEY, '1');
        closeGate();
        renderLogout();
      })
      .catch(function () { fail('password', 'Could not reach the server. Check your connection.'); })
      .then(function () { btn.disabled = false; btn.textContent = label; });
  }

  // Checks with the server that this device's login is still valid
  function check() {
    var t = get(TOKEN_KEY);
    if (!t) { if (!gate.classList.contains('open')) openGate(get(SEEN_KEY) ? 'login' : 'create', ''); return; }
    origFetch(API + 'me', { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) {
        if (r.status === 401) { sessionEnded('Your 3 days are up. Please log in again.'); return; }
        if (r.ok) renderLogout();
      })
      .catch(function () { /* offline: keep the login, try again later */ });
  }

  function init() {
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    gate = document.createElement('div');
    gate.className = 'ma-gate';
    gate.innerHTML = HTML;
    document.body.appendChild(gate);

    $('maTabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setTab(b.getAttribute('data-t')); });
    $('maGo').onclick = submit;
    $('maBack').onclick = function () { window.location.href = 'home.html'; };
    ['maName', 'maMob', 'maPw'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        var p = this.closest('.ma-f'); if (p) p.classList.remove('bad');
      });
      $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    });
    $('maShow').onclick = function () {
      var p = $('maPw'), h = p.type === 'password';
      p.type = h ? 'text' : 'password';
      this.textContent = h ? 'Hide' : 'Show';
    };

    // Reviewer name now comes from the account, so hide the name box
    var rn = $('reviewName');
    if (rn && rn.parentNode) rn.parentNode.style.display = 'none';

    check();
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') check(); });
    window.addEventListener('focus', check);
    setInterval(check, 60000);
  }

  init();
})();
