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
  var gate, tab = 'create', mode = 'main', attempts = 0;
  var pending = null;
  var QUICK_PAGES = ['tomato', 'brinjal', 'cucumber', 'chilli', 'onion', 'ladyfinger', 'potato', 'carrot', 'cabbage', 'corn', 'banana'];
  function isQuick() { return QUICK_PAGES.indexOf(window.LM_SOURCE) > -1; }

  function apiPath(input) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/marketplace/') !== 0 && url.indexOf(location.origin + '/api/marketplace/') !== 0) return null;
    return url.split('?')[0];
  }

  // Adds the login token to every marketplace API call automatically
  window.fetch = function (input, init) {
    var path = apiPath(input);
    if (!path || /\/(login|register|reset-password)$/.test(path)) return origFetch(input, init);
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
    '.ma-gate{position:fixed;left:0;right:0;top:0;bottom:0;z-index:10000;background:rgba(15,17,17,.75);display:none;align-items:flex-start;justify-content:center;padding:16px 20px;overflow-y:auto;-webkit-overflow-scrolling:touch;font-family:"Work Sans",sans-serif}' +
    '.ma-gate.open{display:flex}' +
    '.ma-sheet{width:100%;max-width:400px;margin:auto;background:#fff;border-radius:16px;padding:28px 26px 22px;color:#0F1111}' +
    '.ma-sheet h2{font-size:21px;font-weight:700;margin:0 0 4px}' +
    '.ma-sub{font-size:13.5px;color:#565959;margin:0 0 16px}' +
    '.ma-warn{color:#8a5208;background:#fff1dc;padding:8px 12px;border-radius:8px}' +
    '.ma-ok{color:#0a6b2d;background:#e3f6e8;padding:8px 12px;border-radius:8px;font-weight:600}' +
    '.ma-tabs{display:flex;background:#f0f2f2;border-radius:10px;padding:3px;gap:3px;margin-bottom:14px}' +
    '.ma-tabs button{flex:1;border:0;background:transparent;border-radius:8px;padding:8px;font:inherit;font-weight:600;font-size:13.5px;color:#565959;cursor:pointer}' +
    '.ma-tabs button.on{background:#fff;color:#0F1111;box-shadow:0 0 0 1px #E3E6E6}' +
    '.ma-f{margin-bottom:12px}' +
    '.ma-f label{display:block;font-size:12.5px;font-weight:600;color:#565959;margin-bottom:5px}' +
    '.ma-f input{width:100%;padding:10px 12px;border:1.5px solid #E3E6E6;border-radius:9px;font:inherit;font-size:14.5px;background:#f9fafa;color:#111}' +
    '.ma-f input:focus{outline:0;border-color:var(--orange,#F08804);background:#fff}' +
    '.ma-mask{-webkit-text-security:disc;text-security:disc}' +
    '.ma-mask.show{-webkit-text-security:none;text-security:none}' +
    '.ma-f.bad input{border-color:#c2331f;background:#fdeceb}' +
    '.ma-e{display:none;color:#c2331f;font-size:12px;margin-top:5px}' +
    '.ma-f.bad .ma-e{display:block}' +
    '.ma-pw{position:relative}' +
    '.ma-pw button{position:absolute;right:8px;top:50%;transform:translateY(-50%);border:0;background:none;color:#565959;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}' +
    '.ma-go{width:100%;margin-top:4px;background:var(--orange,#F08804);color:#111;border:1px solid var(--orange-dark,#C7620A);border-radius:22px;padding:12px;font:inherit;font-weight:700;font-size:14.5px;cursor:pointer}' +
    '.ma-go:disabled{opacity:.6;cursor:default}' +
    '.ma-link{background:none;border:0;padding:0 0 10px;font:inherit;font-size:13px;font-weight:600;color:#007185;cursor:pointer;display:block}' +
    '.ma-fine{font-size:12px;color:#565959;text-align:center;margin:12px 0 0}' +
    '.ma-user{display:flex;align-items:center;gap:10px;white-space:nowrap;font-size:13px}' +
    '.ma-user button{background:none;border:1px solid rgba(255,255,255,.5);color:#fff;border-radius:16px;padding:5px 12px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}' +
    '.ma-back{background:none;border:0;padding:0 0 12px;font:inherit;font-size:13.5px;font-weight:600;color:#565959;cursor:pointer}' +
    '@media(max-width:560px){.topnav-inner{flex-wrap:wrap;row-gap:10px}.topnav-inner .brand{order:1}.ma-user{order:2;margin-left:auto}.topnav-inner .search-box{order:3;flex:0 0 100%}.ma-hi{max-width:90px;overflow:hidden;text-overflow:ellipsis}}';

  var NOAUTO = ' autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" ';
  function pwField(fid, iid, eid, label, nm) {
    return '<div class="ma-f" id="' + fid + '"><label for="' + iid + '">' + label + '</label><div class="ma-pw"><input id="' + iid + '" class="ma-mask" type="text" name="' + nm + '"' + NOAUTO + '><button type="button" class="ma-show" data-for="' + iid + '">Show</button></div><div class="ma-e" id="' + eid + '"></div></div>';
  }

  var HTML =
    '<div class="ma-sheet" role="dialog" aria-modal="true" aria-labelledby="maTitle">' +
    '<button type="button" class="ma-back" id="maBack">\u2190 Back</button>' +
    '<h2 id="maTitle">Welcome to LocalMart</h2>' +
    '<p class="ma-sub" id="maSub"></p>' +
    '<div class="ma-tabs" id="maTabs"><button type="button" data-t="create">Create account</button><button type="button" data-t="login">Log in</button></div>' +
    '<div class="ma-f" id="maFName"><label for="maName">Name</label><input id="maName" type="text" name="lm_nm_x"' + NOAUTO + '><div class="ma-e" id="maEName"></div></div>' +
    '<div class="ma-f" id="maFMob"><label for="maMob">Mobile number</label><input id="maMob" type="tel" inputmode="numeric" maxlength="12" placeholder="10-digit number" name="lm_mb_x"' + NOAUTO + '><div class="ma-e" id="maEMob"></div></div>' +
    pwField('maFPw', 'maPw', 'maEPw', 'Password', 'lm_pw_x') +
    '<button type="button" class="ma-link" id="maForgot" style="display:none">Forgot password?</button>' +
    '<button type="button" class="ma-go" id="maGo"></button>' +
    pwField('maFNew', 'maNew', 'maENew', 'New password', 'lm_np_x') +
    pwField('maFRe', 'maRe', 'maERe', 'Retype new password', 'lm_rp_x') +
    '<button type="button" class="ma-go" id="maReset" style="display:none">Change password</button>' +
    '<button type="button" class="ma-link" id="maBackLogin" style="display:none;margin:12px auto 0">\u2190 Back to Log in</button>' +
    '<p class="ma-fine">You will stay logged in on this device for 3 days unless you log out.</p>' +
    '</div>';

  var FIELDS = {
    name: ['maFName', 'maEName'], mobile: ['maFMob', 'maEMob'], password: ['maFPw', 'maEPw'],
    newpw: ['maFNew', 'maENew'], repw: ['maFRe', 'maERe']
  };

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
  function show(id, on) { $(id).style.display = on ? '' : 'none'; }

  function setSub(text, cls) { var s = $('maSub'); s.textContent = text; s.className = 'ma-sub' + (cls ? ' ' + cls : ''); }

  function setTab(t) { setTab0(t); if (isQuick()) quickLayout(t); }
  function quickLayout(t) {
    show('maTabs', true); show('maFPw', false); show('maForgot', false); show('maGo', true);
    $('maFName').style.display = t === 'create' ? 'block' : 'none';
    $('maFName').querySelector('label').textContent = 'Name';
    $('maGo').textContent = t === 'create' ? 'Create account' : 'Log in';
    $('maTitle').textContent = t === 'create' ? 'Welcome' : 'Welcome back';
    setSub(t === 'create' ? 'Enter your name and mobile number.' : 'Enter your mobile number to log in.');
  }
  function setTab0(t) {
    tab = t; mode = 'main';
    Array.prototype.forEach.call($('maTabs').children, function (b) { b.classList.toggle('on', b.getAttribute('data-t') === t); });
    show('maTabs', true);
    $('maFName').style.display = t === 'create' ? 'block' : 'none';
    show('maFPw', true); show('maGo', true);
    show('maFNew', false); show('maFRe', false); show('maReset', false); show('maBackLogin', false);
    show('maForgot', t === 'login' && attempts >= 2);
    $('maGo').textContent = t === 'create' ? 'Create account' : 'Log in';
    $('maTitle').textContent = t === 'create' ? 'Welcome to LocalMart' : 'Welcome back';
    setSub(t === 'create' ? 'Create an account to continue.' : 'Log in to continue.');     if (isQuick()) {       show('maTabs', false); show('maFPw', false); show('maForgot', false);       $('maFName').style.display = 'block';       $('maFName').querySelector('label').textContent = 'Name (optional)';       $('maGo').textContent = 'Continue';       $('maTitle').textContent = 'Welcome';       setSub('Enter your mobile number to continue.');     }
    clearErrors();
  }

  function showReset() {
    mode = 'reset';
    show('maTabs', false); show('maFName', false); show('maFPw', false); show('maGo', false); show('maForgot', false);
    show('maFNew', true); show('maFRe', true); show('maReset', true); show('maBackLogin', true);
    $('maNew').value = ''; $('maRe').value = '';
    $('maTitle').textContent = 'Reset password';
    setSub('Enter your mobile number and a new password.');
    clearErrors();
  }

  function openGate(t, note) {
    attempts = 0;
    setTab(t);
    $('maPw').value = '';
    if (note) setSub(note, 'ma-warn');
    gate.classList.add('open');
    fitGate();
  }
  function closeGate() { gate.classList.remove('open'); }

  // Keeps the popup inside the visible area when the keyboard opens
  function fitGate() {
    if (!gate) return;
    var vv = window.visualViewport;
    if (vv) {
      gate.style.top = vv.offsetTop + 'px';
      gate.style.height = vv.height + 'px';
      gate.style.bottom = 'auto';
    }
  }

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

  function quickSubmit() {
    clearErrors();
    var mobile = $('maMob').value.replace(/\s/g, '');
    var name = $('maName').value.trim();
    var creating = tab === 'create';
    if (creating && !name) { fail('name', 'Enter your name'); return; }
    var mErr = mobileError(mobile);
    if (mErr) { fail('mobile', mErr); return; }
    var btn = $('maGo');
    btn.disabled = true; btn.textContent = 'Please wait...';
    origFetch(API + (creating ? 'quick-register' : 'quick-login'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creating ? { mobile: mobile, name: name } : { mobile: mobile })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (!x.ok || !x.d.success) { fail(x.d.field || 'mobile', x.d.message || 'Something went wrong. Try again.'); return; }
        if (creating) { setTab('login'); setSub('Account created. Now log in with your mobile number.', 'ma-ok'); return; }
        set(TOKEN_KEY, x.d.token); set(NAME_KEY, x.d.name); set(SEEN_KEY, '1');
        closeGate(); renderLogout();
        if (pending) { var cb = pending; pending = null; cb(); }
      })
      .catch(function () { fail('mobile', 'Could not reach the server. Check your connection.'); })
      .then(function () { btn.disabled = false; btn.textContent = tab === 'create' ? 'Create account' : 'Log in'; });
  }

  function quickSubmitOld() {
    clearErrors();
    var mobile = $('maMob').value.replace(/\s/g, '');
    var name = $('maName').value.trim();
    var mErr = mobileError(mobile);
    if (mErr) { fail('mobile', mErr); return; }
    var btn = $('maGo'), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Please wait...';
    origFetch(API + 'quick-login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: mobile, name: name })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (!x.ok || !x.d.success) { fail(x.d.field || 'mobile', x.d.message || 'Something went wrong. Try again.'); return; }
        set(TOKEN_KEY, x.d.token); set(NAME_KEY, x.d.name); set(SEEN_KEY, '1');
        closeGate(); renderLogout();
        if (pending) { var cb = pending; pending = null; cb(); }
      })
      .catch(function () { fail('mobile', 'Could not reach the server. Check your connection.'); })
      .then(function () { btn.disabled = false; btn.textContent = label; });
  }

  function submit() {
    if (isQuick()) { quickSubmit(); return; }
    if (mode === 'reset') { doReset(); return; }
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
    var src = window.LM_SOURCE || (location.pathname.split('/').pop() || 'home').replace('.html', ''); var body = tab === 'create' ? { name: name, mobile: mobile, password: pw, source: src } : { mobile: mobile, password: pw };

    origFetch(API + (tab === 'create' ? 'register' : 'login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
      .then(function (x) {
        if (!x.ok || !x.d.success) {
          if (x.d.field) fail(x.d.field, x.d.message);
          else fail('password', x.d.message || 'Something went wrong. Try again.');
          if (tab === 'login' && x.status === 401) {
            attempts++;
            if (attempts >= 2) show('maForgot', true);
          }
          return;
        }
        attempts = 0;
        set(TOKEN_KEY, x.d.token);
        set(NAME_KEY, x.d.name);
        set(SEEN_KEY, '1');
        closeGate();
        renderLogout();
        if (pending) {
          var cb = pending;
          pending = null;
          cb();
        }
      })
      .catch(function () { fail('password', 'Could not reach the server. Check your connection.'); })
      .then(function () { btn.disabled = false; btn.textContent = label; });
  }

  function doReset() {
    clearErrors();
    var mobile = $('maMob').value.replace(/\s/g, '');
    var np = $('maNew').value, rp = $('maRe').value;
    var bad = false;
    var mErr = mobileError(mobile);
    if (mErr) { fail('mobile', mErr); bad = true; }
    if (!np) { fail('newpw', 'Enter a new password'); bad = true; }
    else if (np.length < 6) { fail('newpw', 'Password needs at least 6 characters'); bad = true; }
    if (!rp) { fail('repw', 'Retype the new password'); bad = true; }
    else if (np && rp !== np) { fail('repw', 'Passwords do not match'); bad = true; }
    if (bad) return;

    var btn = $('maReset');
    btn.disabled = true;
    btn.textContent = 'Please wait...';
    origFetch(API + 'reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: mobile, password: np })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (!x.ok || !x.d.success) {
          fail(x.d.field || 'newpw', x.d.message || 'Something went wrong. Try again.');
          return;
        }
        attempts = 0;
        setTab('login');
        $('maPw').value = '';
        setSub('Password changed successfully. Now log in with your new password.', 'ma-ok');
      })
      .catch(function () { fail('newpw', 'Could not reach the server. Check your connection.'); })
      .then(function () { btn.disabled = false; btn.textContent = 'Change password'; });
  }

  // Checks with the server that this device's login is still valid
  function check() {
    var t = get(TOKEN_KEY);
    if (!t) return;
    origFetch(API + 'me', { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) {
        if (r.status === 401) { sessionEnded('Your 3 days are up. Please log in again.'); return; }
        if (r.ok) renderLogout();
      })
      .catch(function () { /* offline: keep the login, try again later */ });
  }

  window.requireLogin = function (cb) {
    if (get(TOKEN_KEY)) { cb(); return; }
    pending = cb;
    openGate(get(SEEN_KEY) ? 'login' : 'create', '');
  };

  function init() {
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    gate = document.createElement('div');
    gate.className = 'ma-gate';
    gate.innerHTML = HTML;
    document.body.appendChild(gate);

    $('maTabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { attempts = 0; setTab(b.getAttribute('data-t')); } });
    $('maGo').onclick = submit;
    $('maReset').onclick = doReset;
    $('maForgot').onclick = showReset;
    $('maBackLogin').onclick = function () { setTab('login'); };
    $('maBack').onclick = function () { pending = null; closeGate(); };
    ['maName', 'maMob', 'maPw', 'maNew', 'maRe'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        var p = this.closest('.ma-f'); if (p) p.classList.remove('bad');
      });
      $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
      $(id).addEventListener('focus', function () {
        var el = this;
        setTimeout(function () { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }, 300);
      });
    });
    Array.prototype.forEach.call(gate.querySelectorAll('.ma-show'), function (b) {
      b.onclick = function () {
        var p = $(this.getAttribute('data-for'));
        var on = p.classList.toggle('show');
        this.textContent = on ? 'Hide' : 'Show';
      };
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', fitGate);
      window.visualViewport.addEventListener('scroll', fitGate);
    }
    window.addEventListener('resize', fitGate);

        var pushJs = document.createElement('script');
    pushJs.src = '/push.js';
    document.body.appendChild(pushJs);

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
