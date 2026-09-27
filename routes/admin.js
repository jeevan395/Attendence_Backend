<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<meta http-equiv="Pragma" content="no-cache">
<meta http-equiv="Expires" content="0">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Admin</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --green:#16a34a; --green-dark:#0f7c39; --green-soft:#e8f7ee;
  --bg:#f5f6f5; --card:#fff; --ink:#14161a; --ink-soft:#6b7280; --line:#eceeec;
  --red:#d9605f; --red-soft:#fdefef; --amber:#c8912f; --amber-soft:#fff1dc;
}
*{box-sizing:border-box;}
html,body{margin:0;padding:0;}
body{background:var(--bg);font-family:'Inter',sans-serif;color:var(--ink);}

/* ---------- LOGIN GATE ---------- */
#gate{
  min-height:100vh;
  min-height:100svh; /* small viewport height: shrinks with the keyboard instead of fighting it */
  display:flex;align-items:center;justify-content:center;padding:24px;
  background:linear-gradient(160deg,#12151c,#1A1D24 55%,#12151c);
  box-sizing:border-box;
}
.gate-card{
  width:100%;max-width:380px;background:#fff;border-radius:20px;padding:36px 30px;
  box-shadow:0 20px 60px rgba(0,0,0,.35);
}
.gate-card h1{font-family:'Manrope',sans-serif;font-size:20px;font-weight:800;margin:0 0 6px;}
.gate-card p.sub{color:var(--ink-soft);font-size:13.5px;margin:0 0 20px;}
.gate-card label{font-size:12.5px;color:var(--ink-soft);font-weight:600;margin-bottom:6px;display:block;}
.gate-card input{
  width:100%;padding:11px 13px;border:1.5px solid var(--line);border-radius:10px;
  font-family:inherit;font-size:14.5px;background:#f9fafb;margin-bottom:14px;
}
.gate-card input:focus{outline:none;border-color:var(--green);background:#fff;}
.gate-name{
  display:inline-flex;align-items:center;gap:8px;background:var(--green-soft);color:var(--green-dark);
  font-weight:700;font-size:13px;padding:6px 12px;border-radius:99px;margin-bottom:14px;
}
.gate-btn{
  width:100%;background:var(--green);color:#fff;border:none;padding:12px;border-radius:10px;
  font-weight:700;font-size:14.5px;font-family:inherit;cursor:pointer;
}
.gate-btn:hover{background:var(--green-dark);}
.gate-err{color:var(--red);font-size:12.5px;margin:-6px 0 12px;display:none;}
.gate-err.show{display:block;}
.gate-back{background:none;border:none;color:var(--ink-soft);font-size:12.5px;cursor:pointer;margin-top:10px;padding:0;}

/* ---------- DASHBOARD ---------- */
#dash{display:none;}
.topbar{
  display:flex;align-items:center;justify-content:space-between;padding:16px 24px 16px 100px;
  background:var(--card);border-bottom:1px solid var(--line);
}
@media (max-width:480px){
  .topbar{padding-left:90px;flex-wrap:wrap;row-gap:8px;}
}.topbar h1{font-family:'Manrope',sans-serif;font-size:17px;font-weight:800;margin:0;}
.topbar .who{font-size:12.5px;color:var(--ink-soft);}
.logout-btn{background:none;border:1px solid var(--line);border-radius:8px;padding:7px 13px;font-size:12.5px;font-weight:600;color:var(--ink-soft);cursor:pointer;}
.logout-btn:hover{background:var(--bg);}

.tabs{display:flex;gap:6px;padding:14px 24px 0;background:var(--card);border-bottom:1px solid var(--line);}
.tab{padding:10px 16px;font-size:13.5px;font-weight:700;color:var(--ink-soft);border:none;background:none;cursor:pointer;border-bottom:2px solid transparent;}
.tab.active{color:var(--green-dark);border-bottom-color:var(--green);}

.wrap{max-width:920px;margin:0 auto;padding:22px 20px 60px;}
.view{display:none;} .view.active{display:block;}

.panel{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:18px;}
.panel h3{margin:0 0 4px;font-size:15px;font-weight:700;}
.panel .hint{font-size:12px;color:var(--ink-soft);margin:0 0 14px;}

.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.field label{display:block;font-size:12px;color:var(--ink-soft);margin-bottom:5px;font-weight:600;}
.field input{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;font-family:inherit;font-size:13.5px;background:var(--bg);}
.field input:focus{outline:none;border-color:var(--green);background:#fff;}
.field input.err{border-color:var(--red);background:var(--red-soft);}
.field input.err:focus{border-color:var(--red);}
.field-err{color:var(--red);font-size:11.5px;margin:5px 0 0;display:none;}
.field-err.show{display:block;}
.btn{border:none;border-radius:8px;padding:10px 16px;font-family:inherit;font-size:13.5px;font-weight:700;cursor:pointer;}
.btn.pri{background:var(--green);color:#fff;}
.btn.pri:hover{background:var(--green-dark);}
.btn.sm{padding:6px 11px;font-size:12px;border-radius:6px;background:var(--bg);border:1px solid var(--line);color:var(--ink);}

table{width:100%;border-collapse:collapse;font-size:13.5px;}
th{text-align:left;padding:8px 9px;border-bottom:1px solid var(--line);color:var(--ink-soft);font-weight:700;font-size:11.5px;}
td{padding:10px 9px;border-bottom:1px solid var(--line);}
tr:last-child td{border-bottom:none;}

.pill{padding:3px 10px;border-radius:20px;font-size:11.5px;font-weight:600;}
.pill.active{background:var(--green-soft);color:var(--green-dark);}
.pill.inactive{background:var(--red-soft);color:var(--red);}

.toggle{width:38px;height:21px;border-radius:20px;background:var(--line);position:relative;cursor:pointer;border:none;flex-shrink:0;}
.toggle .dot{width:16px;height:16px;border-radius:50%;background:#fff;position:absolute;top:2.5px;left:3px;transition:left .15s;box-shadow:0 1px 2px rgba(0,0,0,.2);}
.toggle.on{background:var(--green);} .toggle.on .dot{left:19px;}

.msg{font-size:12.5px;padding:9px 12px;border-radius:8px;margin-bottom:12px;display:none;}
.msg.show{display:block;} .msg.error{background:var(--red-soft);color:var(--red);} .msg.success{background:var(--green-soft);color:var(--green-dark);}

.shop-select{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;font-family:inherit;font-size:13.5px;background:var(--bg);margin-bottom:14px;}
.count-box{display:inline-flex;align-items:center;gap:8px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 13px;font-size:13px;color:var(--ink-soft);}
.count-box b{font-size:15px;color:var(--ink);}
.limit-row{display:flex;gap:10px;align-items:flex-end;margin-bottom:16px;}
.limit-row .field{width:100px;}
</style>
</head>
<body>

<a href="home.html" style="position:fixed;top:14px;left:14px;z-index:10000;background:#fff;border:1px solid #E4E7EC;border-radius:20px;padding:6px 14px;font-size:12px;font-weight:600;color:#667085;text-decoration:none;box-shadow:0 2px 8px rgba(0,0,0,.08);">← Home</a>

<!-- ===== LOGIN GATE ===== -->
<div id="gate">
  <div class="gate-card" id="step1">
    <h1>Admin</h1>
    <p class="sub">Enter your mobile number to continue.</p>
    <label>Mobile number</label>
    <input id="mobileInput" type="text" maxlength="10" inputmode="numeric" placeholder="10-digit number">
    <div class="gate-err" id="err1"></div>
    <button class="gate-btn" id="btnMobile">Next</button>
  </div>

  <div class="gate-card" id="step2" style="display:none;">
    <div class="gate-name" id="nameDisplay">—</div>
    <h1>Sign in</h1>
    <p class="sub">Enter your EMP ID and password.</p>
    <label>EMP ID</label>
    <input id="empIdInput" type="text">
    <label>Password</label>
    <input id="passInput" type="password">
    <div class="gate-err" id="err2"></div>
    <button class="gate-btn" id="btnLogin">Login</button>
    <button class="gate-back" id="backBtn">← Back</button>
  </div>
</div>

<!-- ===== DASHBOARD ===== -->
<div id="dash">
  <div class="topbar">
    <div>
      <h1>LocalMart Admin</h1>
      <div class="who" id="whoLine"></div>
    </div>
    <button class="logout-btn" id="logoutBtn">Logout</button>
  </div>

  <div class="tabs">
    <button class="tab active" data-v="businesses">Businesses</button>
    <button class="tab" data-v="locations">Locations</button>
    <button class="tab" data-v="employees">Employees</button>
  </div>

  <div class="wrap">

    <!-- BUSINESSES -->
    <section class="view active" id="v-businesses">
      <div class="msg" id="bizMsg"></div>

      <div class="panel">
        <h3>Add a business</h3>
        <p class="hint">shop_id entered manually — no auto-generation.</p>
        <div class="grid2" style="margin-bottom:12px;">
          <div class="field"><label>shop_id</label><input id="nShopId" placeholder="BSS004"><div class="field-err" id="e_nShopId"></div></div>
          <div class="field"><label>shop_name</label><input id="nShopName" placeholder="Blue Fin Aquarium"><div class="field-err" id="e_nShopName"></div></div>
          <div class="field"><label>owner_name</label><input id="nOwnerName"><div class="field-err" id="e_nOwnerName"></div></div>
          <div class="field"><label>contact_number</label><input id="nContact"><div class="field-err" id="e_nContact"></div></div>
          <div class="field"><label>address</label><input id="nAddress"><div class="field-err" id="e_nAddress"></div></div>
          <div class="grid2">
            <div class="field"><label>latitude</label><input id="nLat" placeholder="13.0827"><div class="field-err" id="e_nLat"></div></div>
            <div class="field"><label>longitude</label><input id="nLng" placeholder="80.2707"><div class="field-err" id="e_nLng"></div></div>
          </div>
          <div class="field"><label>max_locations</label><input id="nMaxLoc" type="number" value="1"><div class="field-err" id="e_nMaxLoc"></div></div>
          <div class="field"><label>max_employees</label><input id="nMaxEmp" type="number" value="1"><div class="field-err" id="e_nMaxEmp"></div></div>
        </div>
        <button class="btn pri" id="addBizBtn">Add business</button>
      </div>

      <div class="panel">
        <h3>All businesses</h3>
        <table>
          <thead><tr><th>shop_id</th><th>shop_name</th><th>owner_name</th><th>status</th><th>marketplace</th><th>limits</th><th></th></tr></thead>
          <tbody id="bizTableBody"><tr><td colspan="6">Loading…</td></tr></tbody>
        </table>
      </div>
    </section>

    <!-- LOCATIONS -->
    <section class="view" id="v-locations">
      <div class="msg" id="locMsg"></div>
      <div class="panel">
        <h3>Select a business</h3>
        <select class="shop-select" id="locShopSelect"><option value="">Choose a business…</option></select>

        <div id="locContent" style="display:none;">
          <p class="hint">Admin sets the allowed count only. Owner adds actual locations.</p>
          <div class="limit-row">
            <div class="field"><label>max_locations</label><input id="locMaxInput" type="number"></div>
            <button class="btn pri" id="locSaveBtn">Save limit</button>
          </div>
          <p class="hint">Locations (view only):</p>
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Address</th></tr></thead>
            <tbody id="locTableBody"></tbody>
          </table>
          <div class="count-box" style="margin-top:12px;"><b id="locUsedCount">0</b>&nbsp;of&nbsp;<b id="locMaxCount">0</b>&nbsp;used</div>
        </div>
      </div>
    </section>

    <!-- EMPLOYEES -->
    <section class="view" id="v-employees">
      <div class="msg" id="empMsg"></div>
      <div class="panel">
        <h3>Select a business</h3>
        <select class="shop-select" id="empShopSelect"><option value="">Choose a business…</option></select>

        <div id="empContent" style="display:none;">
          <p class="hint">Admin sets the allowed count only. Owner adds actual employees.</p>
          <div class="limit-row">
            <div class="field"><label>max_employees</label><input id="empMaxInput" type="number"></div>
            <button class="btn pri" id="empSaveBtn">Save limit</button>
          </div>
          <p class="hint">Employees (view only):</p>
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>Contact</th><th>Status</th></tr></thead>
            <tbody id="empTableBody"></tbody>
          </table>
          <div class="count-box" style="margin-top:12px;"><b id="empUsedCount">0</b>&nbsp;of&nbsp;<b id="empMaxCount">0</b>&nbsp;used</div>
        </div>
      </div>
    </section>

  </div>
</div>

<script>
const API = "https://attendence-backend-c50y.onrender.com/api/admin";
let mobileNumber = "", adminData = {};
let businesses = [];

/* ---------------- LOGIN ---------------- */
document.getElementById('btnMobile').onclick = async () => {
  const mobile = document.getElementById('mobileInput').value.trim();
  const err = document.getElementById('err1');
  err.classList.remove('show');
  if (!mobile) { err.textContent = 'Enter mobile number'; err.classList.add('show'); return; }
  try {
    const res = await fetch(`${API}/check-mobile`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact_no: mobile })
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.classList.add('show'); return; }
    mobileNumber = mobile;
    document.getElementById('nameDisplay').textContent = data.emp_name;
    document.getElementById('step1').style.display = 'none';
    document.getElementById('step2').style.display = 'block';
  } catch (e) {
    err.textContent = 'Server error'; err.classList.add('show');
  }
};

document.getElementById('backBtn').onclick = () => {
  document.getElementById('step2').style.display = 'none';
  document.getElementById('step1').style.display = 'block';
};

document.getElementById('btnLogin').onclick = async () => {
  const emp_id = document.getElementById('empIdInput').value.trim();
  const password = document.getElementById('passInput').value;
  const err = document.getElementById('err2');
  err.classList.remove('show');
  if (!emp_id || !password) { err.textContent = 'Enter EMP ID and Password'; err.classList.add('show'); return; }
  try {
    const res = await fetch(`${API}/verify-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact_no: mobileNumber, emp_id, password })
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.classList.add('show'); return; }
    adminData = data;
    localStorage.setItem('adminData', JSON.stringify(adminData));
    startDashboard();
  } catch (e) {
    err.textContent = 'Server error'; err.classList.add('show');
  }
};

document.getElementById('logoutBtn').onclick = () => {
  localStorage.removeItem('adminData');
  location.reload();
};

/* ---------------- DASHBOARD SHELL ---------------- */
function startDashboard(){
  document.getElementById('gate').style.display = 'none';
  document.getElementById('dash').style.display = 'block';
  document.getElementById('whoLine').textContent = adminData.emp_name + ' · ' + adminData.emp_id;
  loadBusinesses();
}

document.querySelectorAll('.tab').forEach(t => {
  t.onclick = async () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.view').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    document.getElementById('v-' + t.dataset.v).classList.add('active');

    // Always pull fresh data from the DB when opening Locations/Employees,
    // so stale typed values never linger after switching tabs.
    await loadBusinesses();
    if (t.dataset.v === 'locations') {
      const sel = document.getElementById('locShopSelect');
      if (sel.value) sel.dispatchEvent(new Event('change'));
    }
    if (t.dataset.v === 'employees') {
      const sel = document.getElementById('empShopSelect');
      if (sel.value) sel.dispatchEvent(new Event('change'));
    }
  };
});

function showMsg(id, text, type){
  const box = document.getElementById(id);
  box.textContent = text; box.className = 'msg show ' + type;
  setTimeout(() => box.classList.remove('show'), 3500);
}

/* ---------------- BUSINESSES ---------------- */
async function loadBusinesses(){
  try {
    const res = await fetch(`${API}/businesses`);
    const data = await res.json();
    businesses = data.data || [];
    renderBusinesses();
    fillShopSelects();
  } catch (e) {
    document.getElementById('bizTableBody').innerHTML = '<tr><td colspan="6">Could not reach server.</td></tr>';
  }
}

function renderBusinesses(){
  const body = document.getElementById('bizTableBody');
  if (!businesses.length) { body.innerHTML = '<tr><td colspan="7">No businesses yet.</td></tr>'; return; }
  body.innerHTML = businesses.map(b => `
    <tr>
      <td>${b.shop_id}</td>
      <td>${b.shop_name || ''}</td>
      <td>${b.owner_name || ''}</td>
      <td><button class="toggle ${b.status==='active'?'on':''}" data-shop="${b.shop_id}" data-field="status"><span class="dot"></span></button></td>
      <td><button class="toggle ${b.marketplace_status==='active'?'on':''}" data-shop="${b.shop_id}" data-field="marketplace_status"><span class="dot"></span></button></td>
      <td>${b.max_locations||0} loc · ${b.max_employees||0} emp</td>
      <td><button class="btn sm" style="color:var(--red);" data-del="${b.shop_id}">Delete</button></td>
    </tr>
  `).join('');

  body.querySelectorAll('.toggle').forEach(tg => {
    tg.onclick = async () => {
      const shopId = tg.dataset.shop, field = tg.dataset.field;
      const turningOn = !tg.classList.contains('on');
      const label = field === 'status' ? 'business access (billing/inventory/marketplace)' : 'marketplace visibility';
      if (!confirm(`Set ${label} for ${shopId} to ${turningOn ? 'ACTIVE' : 'INACTIVE'}?`)) return;
      try {
        const res = await fetch(`${API}/business-toggle`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shop_id: shopId, field, value: turningOn ? 'active' : 'inactive' })
        });
        const data = await res.json();
        if (!res.ok || !data.success) { showMsg('bizMsg', data.message || 'Could not update', 'error'); return; }
        tg.classList.toggle('on');
        showMsg('bizMsg', 'Updated', 'success');
        loadBusinesses();
      } catch (e) { showMsg('bizMsg', 'Server error', 'error'); }
    };
  });

  body.querySelectorAll('[data-del]').forEach(btn => {
    btn.onclick = async () => {
      const shopId = btn.dataset.del;
      if (!confirm(`Delete business ${shopId}? This cannot be undone.`)) return;
      if (!confirm(`Are you absolutely sure? All data for ${shopId} will be permanently removed.`)) return;
      try {
        const res = await fetch(`${API}/business-delete`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shop_id: shopId })
        });
        const data = await res.json();
        if (!res.ok || !data.success) { showMsg('bizMsg', data.message || 'Could not delete business', 'error'); return; }
        showMsg('bizMsg', `${shopId} deleted`, 'success');
        loadBusinesses();
      } catch (e) { showMsg('bizMsg', 'Server error', 'error'); }
    };
  });
}

const BIZ_FIELD_TO_INPUT = {
  shop_id: 'nShopId', shop_name: 'nShopName', owner_name: 'nOwnerName',
  contact_number: 'nContact', address: 'nAddress', latitude: 'nLat',
  longitude: 'nLng', max_locations: 'nMaxLoc', max_employees: 'nMaxEmp'
};

function clearBizFieldErrors(){
  Object.values(BIZ_FIELD_TO_INPUT).forEach(inputId => {
    document.getElementById(inputId).classList.remove('err');
    const errEl = document.getElementById('e_' + inputId);
    errEl.textContent = '';
    errEl.classList.remove('show');
  });
}

function showBizFieldError(field, message){
  const inputId = BIZ_FIELD_TO_INPUT[field];
  if (!inputId) { showMsg('bizMsg', message, 'error'); return; }
  document.getElementById(inputId).classList.add('err');
  const errEl = document.getElementById('e_' + inputId);
  errEl.textContent = message;
  errEl.classList.add('show');
}

function validateBizForm(body){
  if (!body.shop_id) return { field: 'shop_id', message: 'shop_id is required' };
  if (!body.shop_name) return { field: 'shop_name', message: 'shop_name is required' };
  if (!body.owner_name) return { field: 'owner_name', message: 'owner_name is required' };
  if (!body.address) return { field: 'address', message: 'address is required' };

  const contact = body.contact_number || '';
  if (contact.length === 0) {
    return { field: 'contact_number', message: 'contact_number is required' };
  } else if (!/^[0-9]+$/.test(contact)) {
    return { field: 'contact_number', message: 'contact_number must contain digits only' };
  } else if (contact.length < 10) {
    return { field: 'contact_number', message: `Only ${contact.length} digits entered — needs exactly 10` };
  } else if (contact.length > 10) {
    return { field: 'contact_number', message: `${contact.length} digits entered — exceeds 10, remove ${contact.length - 10}` };
  }

  if (body.latitude === '' || isNaN(Number(body.latitude))) return { field: 'latitude', message: 'latitude must be a valid number' };
  if (body.longitude === '' || isNaN(Number(body.longitude))) return { field: 'longitude', message: 'longitude must be a valid number' };
  if (!Number.isInteger(Number(body.max_locations)) || Number(body.max_locations) < 1) return { field: 'max_locations', message: 'Must be a whole number, minimum 1' };
  if (!Number.isInteger(Number(body.max_employees)) || Number(body.max_employees) < 1) return { field: 'max_employees', message: 'Must be a whole number, minimum 1' };
  return null;
}

// Clear a field's red-error state as soon as the person edits it
Object.values(BIZ_FIELD_TO_INPUT).forEach(inputId => {
  document.getElementById(inputId).addEventListener('input', () => {
    document.getElementById(inputId).classList.remove('err');
    const errEl = document.getElementById('e_' + inputId);
    errEl.textContent = '';
    errEl.classList.remove('show');
  });
});

document.getElementById('addBizBtn').onclick = async () => {
  clearBizFieldErrors();
  const body = {
    shop_id: document.getElementById('nShopId').value.trim(),
    shop_name: document.getElementById('nShopName').value.trim(),
    owner_name: document.getElementById('nOwnerName').value.trim(),
    contact_number: document.getElementById('nContact').value.trim(),
    address: document.getElementById('nAddress').value.trim(),
    latitude: document.getElementById('nLat').value.trim(),
    longitude: document.getElementById('nLng').value.trim(),
    max_locations: document.getElementById('nMaxLoc').value,
    max_employees: document.getElementById('nMaxEmp').value
  };
  const err = validateBizForm(body);
  if (err) { showBizFieldError(err.field, err.message); return; }
  if (!confirm(`Add new business "${body.shop_name}" (${body.shop_id})?`)) return;
  try {
    const res = await fetch(`${API}/business-add`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      if (data.field) { showBizFieldError(data.field, data.message || 'Invalid value'); }
      else { showMsg('bizMsg', data.message || 'Could not add business', 'error'); }
      return;
    }
    showMsg('bizMsg', `Business ${data.shop_id} added`, 'success');
    ['nShopId','nShopName','nOwnerName','nContact','nAddress','nLat','nLng'].forEach(id => document.getElementById(id).value = '');
        document.getElementById('nMaxLoc').value = 1;
    document.getElementById('nMaxEmp').value = 1;
    loadBusinesses();
  } catch (e) { showMsg('bizMsg', 'Server error', 'error'); }
};
/* ---------------- SHOP SELECT DROPDOWNS ---------------- */
function fillShopSelects(){
  ['locShopSelect','empShopSelect'].forEach(id => {
    const sel = document.getElementById(id);
    const current = sel.value;
    sel.innerHTML = '<option value="">Choose a business…</option>' +
      businesses.map(b => `<option value="${b.shop_id}">${b.shop_id} — ${b.shop_name}</option>`).join('');
    if (current) sel.value = current;
  });
}

/* ---------------- LOCATIONS ---------------- */
document.getElementById('locShopSelect').onchange = async (e) => {
  const shopId = e.target.value;
  if (!shopId) { document.getElementById('locContent').style.display = 'none'; return; }
  document.getElementById('locContent').style.display = 'block';
  const biz = businesses.find(b => b.shop_id === shopId);
  document.getElementById('locMaxInput').value = biz ? biz.max_locations : 0;

  try {
    const res = await fetch(`${API}/business-locations?shop_id=${shopId}`);
    const data = await res.json();
    const rows = data.data || [];
    document.getElementById('locTableBody').innerHTML = rows.length
      ? rows.map(r => `<tr><td>${r.location_code}</td><td>${r.location_name||''}</td><td>${r.address||''}</td></tr>`).join('')
      : '<tr><td colspan="3">No locations added by owner yet.</td></tr>';
    document.getElementById('locUsedCount').textContent = rows.length;
    document.getElementById('locMaxCount').textContent = biz ? biz.max_locations : 0;
  } catch (e) { showMsg('locMsg', 'Could not load locations', 'error'); }
};

document.getElementById('locSaveBtn').onclick = async () => {
  const shopId = document.getElementById('locShopSelect').value;
  const value = document.getElementById('locMaxInput').value;
  if (!shopId) return;
  if (!confirm(`Set max_locations for ${shopId} to ${value}? If this is lower than locations already in use, it will be rejected.`)) return;
  try {
    const res = await fetch(`${API}/business-set-limit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shop_id: shopId, field: 'max_locations', value })
    });
    const data = await res.json();
    if (!res.ok || !data.success) { showMsg('locMsg', data.message || 'Could not update limit', 'error'); return; }
    showMsg('locMsg', 'Limit updated', 'success');
    loadBusinesses();
    document.getElementById('locShopSelect').dispatchEvent(new Event('change'));
  } catch (e) { showMsg('locMsg', 'Server error', 'error'); }
};

/* ---------------- EMPLOYEES ---------------- */
document.getElementById('empShopSelect').onchange = async (e) => {
  const shopId = e.target.value;
  if (!shopId) { document.getElementById('empContent').style.display = 'none'; return; }
  document.getElementById('empContent').style.display = 'block';
  const biz = businesses.find(b => b.shop_id === shopId);
  document.getElementById('empMaxInput').value = biz ? biz.max_employees : 0;

  try {
    const res = await fetch(`${API}/business-employees?shop_id=${shopId}`);
    const data = await res.json();
    const rows = data.data || [];
    document.getElementById('empTableBody').innerHTML = rows.length
      ? rows.map(r => `<tr><td>${r.emp_name||''}</td><td>${r.role||''}</td><td>${r.contact_no||''}</td><td><span class="pill ${r.status==='LOGIN'?'active':'inactive'}">${r.status||''}</span></td></tr>`).join('')
      : '<tr><td colspan="4">No employees added by owner yet.</td></tr>';
    document.getElementById('empUsedCount').textContent = rows.length;
    document.getElementById('empMaxCount').textContent = biz ? biz.max_employees : 0;
  } catch (e) { showMsg('empMsg', 'Could not load employees', 'error'); }
};

document.getElementById('empSaveBtn').onclick = async () => {
  const shopId = document.getElementById('empShopSelect').value;
  const value = document.getElementById('empMaxInput').value;
  if (!shopId) return;
  if (!confirm(`Set max_employees for ${shopId} to ${value}? If this is lower than employees already in use, it will be rejected.`)) return;
  try {
    const res = await fetch(`${API}/business-set-limit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shop_id: shopId, field: 'max_employees', value })
    });
    const data = await res.json();
    if (!res.ok || !data.success) { showMsg('empMsg', data.message || 'Could not update limit', 'error'); return; }
    showMsg('empMsg', 'Limit updated', 'success');
    loadBusinesses();
    document.getElementById('empShopSelect').dispatchEvent(new Event('change'));
  } catch (e) { showMsg('empMsg', 'Server error', 'error'); }
};

/* ---------------- AUTO-RESUME SESSION ---------------- */
/* ---------------- ENTER KEY SUPPORT ---------------- */
document.getElementById('mobileInput').addEventListener('keyup', e => {
  if (e.key === 'Enter') document.getElementById('btnMobile').click();
});
document.getElementById('empIdInput').addEventListener('keyup', e => {
  if (e.key === 'Enter') document.getElementById('btnLogin').click();
});
document.getElementById('passInput').addEventListener('keyup', e => {
  if (e.key === 'Enter') document.getElementById('btnLogin').click();
});

/* ---------------- AUTO-RESUME SESSION ---------------- */
  (function(){
  try {
    const saved = JSON.parse(localStorage.getItem('adminData') || 'null');
    if (saved && saved.emp_id) { adminData = saved; startDashboard(); }
  } catch(e){}
})();
</script>
</body>
</html>
