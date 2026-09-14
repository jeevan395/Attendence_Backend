<!DOCTYPE html>
<html lang="en">

  <head>
    <meta charset="UTF-8">
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
    <meta http-equiv="Pragma" content="no-cache">
    <meta http-equiv="Expires" content="0">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Send Invoices</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/tabler-icons/2.44.0/iconfont/tabler-icons.min.css">
    <style>
    :root {
      --green: #16a34a;
      --green-dark: #0f7c39;
      --green-soft: #e8f7ee;
      --bg: #f5f6f5;
      --card: #ffffff;
      --ink: #14161a;
      --ink-soft: #6b7280;
      --ink-muted: #9ca3af;
      --line: #eceeec;
      --gray-soft: #f1efe8;

      --blue-bg: #eef4ff;
      --blue-ink: #3b6fd9;
      --blue-dark: #1e3f8f;
      --orange-bg: #fff6ec;
      --orange-ink: #d98a3d;
      --red-bg: #fdefef;
      --red-ink: #d9605f;

      --content-max: 620px;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body { background: var(--bg); font-family: 'Inter', sans-serif; color: var(--ink); }

    .content { max-width: var(--content-max); margin: 0 auto; padding: 0 0 40px; }

    .header { background: var(--card); padding: 16px 18px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 12px; }
    .back-btn {
      width: 36px; height: 36px; border-radius: 10px; background: var(--green-soft); color: var(--green-dark);
      border: none; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0;
    }
    .header-title { font-family: 'Manrope', sans-serif; font-weight: 800; font-size: 17px; margin: 0; }
    .header-sub { font-size: 11.5px; color: var(--ink-soft); margin: 2px 0 0; }
    .shift-strip-mini { background: var(--card); border-bottom: 1px solid var(--line); padding: 8px 18px; display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11.5px; }
    .shift-strip-mini .ss-label { color: var(--ink-soft); }
    .shift-strip-mini .ss-value { font-weight: 700; color: var(--ink); }

    .turn-banner {
      margin: 14px 18px 0; padding: 10px 14px; border-radius: 10px; font-size: 12px; font-weight: 700;
      display: flex; align-items: center; justify-content: space-between; gap: 7px; flex-wrap: wrap;
    }
    .turn-banner.mine { background: var(--green-soft); color: var(--green-dark); }
    .turn-banner.notmine { background: var(--gray-soft); color: var(--ink-soft); }
    .turn-timer-pill {
      font-size: 11.5px; font-weight: 800; padding: 3px 10px; border-radius: 20px; white-space: nowrap;
      background: rgba(255,255,255,0.6);
    }

    .toggle-row { display: flex; gap: 10px; padding: 14px 18px 4px; }
    .toggle-card {
      flex: 1; background: var(--card); border-radius: 14px; border: 1px solid var(--line);
      padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .toggle-label { font-size: 12.5px; font-weight: 700; margin: 0; font-family: 'Manrope', sans-serif; }
    .toggle-sub { font-size: 10px; color: var(--ink-soft); margin: 2px 0 0; }
    .switch { position: relative; width: 42px; height: 24px; flex-shrink: 0; }
    .switch input { opacity: 0; width: 0; height: 0; }
    .slider { position: absolute; cursor: pointer; inset: 0; background: #d3d1c7; border-radius: 24px; transition: 0.2s; }
    .slider::before {
      position: absolute; content: ""; height: 18px; width: 18px; left: 3px; bottom: 3px;
      background: white; border-radius: 50%; transition: 0.2s;
    }
    input:checked + .slider { background: var(--green); }
    input:checked + .slider::before { transform: translateX(18px); }
    .switch.emergency input:checked + .slider { background: var(--red-ink); }

    .toast {
      position: fixed; top: 16px; left: 50%; transform: translateX(-50%) translateY(-20px);
      background: var(--ink); color: #fff; padding: 11px 18px; border-radius: 10px;
      font-size: 12.5px; font-weight: 600; opacity: 0; pointer-events: none;
      transition: opacity 0.3s ease, transform 0.3s ease; z-index: 300; max-width: 90vw; text-align: center;
    }
    .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    /* ---- Compact list (WhatsApp/PhonePe style) ---- */
    .list-wrap { padding: 16px 18px 0; }
    .empty-note { font-size: 13px; color: var(--ink-soft); text-align: center; padding: 40px 20px; }
    .invoice-rows { background: var(--card); border-radius: 12px; border: 0.5px solid var(--line); overflow: hidden; }
    .inv-row {
      display: flex; align-items: center; gap: 10px; padding: 12px 14px;
      border-bottom: 0.5px solid var(--line); cursor: pointer;
    }
    .inv-row:last-child { border-bottom: none; }
    .inv-row.gray-mode { opacity: 0.55; }
    .avatar {
      width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      font-size: 13px; font-weight: 700; flex-shrink: 0; font-family: 'Manrope', sans-serif;
    }
    .row-mid { flex: 1; min-width: 0; }
    .row-name { font-size: 13px; font-weight: 700; margin: 0; font-family: 'Manrope', sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row-meta { font-size: 10.5px; color: var(--ink-soft); margin: 2px 0 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row-right { text-align: right; flex-shrink: 0; }
    .row-amt { font-size: 13px; font-weight: 700; margin: 0; }
    .row-status-line { display: flex; align-items: center; gap: 3px; justify-content: flex-end; margin-top: 3px; }
    .row-status { font-size: 9.5px; font-weight: 700; margin: 0; display: flex; align-items: center; gap: 3px; }
    .row-status i { font-size: 11px; }
    .status-wa-pending { color: var(--orange-ink); }
    .status-em-pending { color: var(--red-ink); }
    .status-sent { color: var(--green-dark); }
    .status-failed { color: var(--red-ink); }
    .row-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .icon-btn {
      width: 32px; height: 32px; border-radius: 8px; border: none; display: flex; align-items: center; justify-content: center;
      cursor: pointer; flex-shrink: 0;
    }
    .icon-btn.wa { background: var(--green-soft); color: var(--green-dark); }
    .icon-btn.wa[disabled] { background: var(--gray-soft); color: var(--ink-muted); cursor: default; }
    .icon-btn.del { background: var(--red-bg); color: var(--red-ink); }

    /* ---- Invoice sheet modal ---- */
    .sheet-overlay { display: none; position: fixed; inset: 0; background: rgba(20,22,26,0.4); z-index: 400; align-items: flex-end; justify-content: center; }
    .sheet-overlay.open { display: flex; }
    .sheet-card { background: var(--card); width: 100%; max-width: 460px; border-radius: 18px 18px 0 0; max-height: 88vh; overflow-y: auto; }
    .sheet-close-row { display: flex; justify-content: flex-end; padding: 10px 14px 0; }
    .sheet-close { width: 30px; height: 30px; border-radius: 9px; background: var(--gray-soft); border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; }
    .sheet-head { background: var(--blue-bg); padding: 12px 20px; text-align: center; }
    .sheet-shop { font-size: 15px; font-weight: 700; color: var(--blue-dark); font-family: 'Manrope', sans-serif; margin: 0; }
    .sheet-invrow { display: flex; justify-content: space-between; padding: 10px 20px; border-bottom: 0.5px dashed var(--line); font-size: 12px; color: var(--ink-soft); }
    .sheet-cust { display: flex; justify-content: space-between; padding: 10px 20px; border-bottom: 0.5px dashed var(--line); }
    .sheet-cust p:first-child { font-weight: 700; font-size: 13.5px; margin: 0; }
    .sheet-cust p:last-child { font-size: 11.5px; color: var(--ink-soft); margin: 2px 0 0; }
    .sheet-body { padding: 12px 20px 20px; }
    .sheet-item-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; }
    .sheet-total-row { display: flex; justify-content: space-between; align-items: center; padding-top: 10px; margin-top: 6px; border-top: 0.5px dashed var(--line); }
    .sheet-total-amt { font-size: 16px; font-weight: 700; }
    .sheet-pay-badge { background: var(--green-soft); color: var(--green-dark); font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 20px; }
    .sheet-thanks { text-align: center; font-size: 12px; color: var(--ink-soft); padding: 14px 0 4px; }

    .sheet-below { padding: 14px 20px 20px; border-top: 1px solid var(--line); }
    .sheet-turn-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      font-size: 12px; font-weight: 700; padding: 8px 10px; border-radius: 8px; margin-bottom: 12px;
    }
    .sheet-turn-row.mine { background: var(--green-soft); color: var(--green-dark); }
    .sheet-turn-row.notmine { background: var(--gray-soft); color: var(--ink-soft); }
    .sheet-status-row { display: flex; gap: 8px; margin-bottom: 12px; }
    .pill { flex: 1; text-align: center; font-size: 11px; font-weight: 700; padding: 6px; border-radius: 8px; display: flex; align-items: center; justify-content: center; gap: 5px; }
    .pill-pending { background: var(--orange-bg); color: var(--orange-ink); }
    .pill-sent { background: var(--green-soft); color: var(--green-dark); }
    .pill-failed { background: var(--red-bg); color: var(--red-ink); }
    .pill-none { background: var(--gray-soft); color: var(--ink-soft); }

    .wa-confirm-row { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 12.5px; }
    .wa-confirm-row input { width: 17px; height: 17px; }

    .email-flag-row { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 12px; color: var(--red-ink); background: var(--red-bg); padding: 8px 10px; border-radius: 8px; }

    .not-turn-row { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--ink-soft); background: var(--gray-soft); padding: 8px 10px; border-radius: 8px; }

    .sheet-btn {
      width: 100%; padding: 12px; border-radius: 10px; border: none; font-size: 13px; font-weight: 700;
      cursor: pointer; font-family: inherit; color: #fff; display: flex; align-items: center; justify-content: center; gap: 7px;
    }
    .sheet-btn.wa { background: var(--green); }
    .sheet-btn.done { background: var(--gray-soft); color: var(--ink-soft); cursor: default; }
    .sheet-btn.del { background: var(--red-ink); margin-top: 8px; }
    </style>
  </head>

  <body>
    <div class="toast" id="toast"></div>

    <div class="content">

      <div class="header">
        <button class="back-btn" onclick="location.href='employee-home.html'" aria-label="Back">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <div>
          <p class="header-title">Send Invoices</p>
          <p class="header-sub" id="headerSub">Loading...</p>
        </div>
      </div>

      <div class="shift-strip-mini">
        <span class="ss-label">On shift since <span class="ss-value" id="shiftSinceMini">-</span></span>
        <span class="ss-label">Today <span class="ss-value" id="shiftDurationMini">0h 0m</span></span>
      </div>

      <div class="turn-banner notmine" id="turnBanner">
        <span id="turnBannerText">Checking turn status...</span>
        <span class="turn-timer-pill" id="turnTimerPill" style="display:none;"></span>
      </div>

      <div class="toggle-row">
        <div class="toggle-card">
          <div>
            <p class="toggle-label">Skip Me</p>
            <p class="toggle-sub">Skip my turn in rotation</p>
          </div>
          <label class="switch">
            <input type="checkbox" id="skipMeToggle">
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-card">
          <div>
            <p class="toggle-label">Emergency</p>
            <p class="toggle-sub" id="emergencySub">Request priority turn</p>
          </div>
          <label class="switch emergency">
            <input type="checkbox" id="emergencyToggle">
            <span class="slider"></span>
          </label>
        </div>
      </div>

      <div class="list-wrap">
        <div class="invoice-rows" id="invoiceRows">
          <p class="empty-note">Loading your invoices...</p>
        </div>
      </div>

    </div>

    <!-- Invoice sheet modal -->
    <div class="sheet-overlay" id="sheetOverlay">
      <div class="sheet-card">
        <div class="sheet-close-row">
          <button class="sheet-close" onclick="closeSheet()" aria-label="Close">✕</button>
        </div>
        <div class="sheet-head">
          <p class="sheet-shop" id="sheetShop">Your Shop</p>
        </div>
        <div class="sheet-invrow">
          <span id="sheetInvNo">-</span>
          <span id="sheetInvDate">-</span>
        </div>
        <div class="sheet-cust">
          <div>
            <p id="sheetCustName">-</p>
            <p id="sheetCustPhone">-</p>
          </div>
        </div>
        <div class="sheet-body">
          <div id="sheetItems"></div>
          <div class="sheet-total-row">
            <span class="sheet-total-amt" id="sheetTotal">₹0</span>
            <span class="sheet-pay-badge" id="sheetPayBadge">-</span>
          </div>
          <div class="sheet-thanks">Thanks for shopping with us!</div>
        </div>
        <div class="sheet-below">
          <div class="sheet-turn-row notmine" id="sheetTurnRow" style="display:none;">
            <span id="sheetTurnText">-</span>
            <span id="sheetTurnTimer">-</span>
          </div>
          <div class="sheet-status-row">
            <span class="pill" id="sheetWaPill">-</span>
            <span class="pill" id="sheetEmPill">-</span>
          </div>
          <div id="sheetActionArea"></div>
        </div>
      </div>
    </div>

    <script>
      const API_BASE = 'https://attendence-backend-c50y.onrender.com';
      let loginData = {};
      try { loginData = JSON.parse(localStorage.getItem('loginData') || '{}'); } catch (e) {}

      if (!loginData.emp_id) {
        window.location.href = 'index.html';
      }

      // How long to wait before treating an un-delivered WhatsApp / an
      // unresolved email as "stuck" and offering the delete icon.
      const STUCK_AFTER_MS = 5 * 60 * 1000; // 5 minutes

      // ---------- Turn-based restriction state ----------
      // isMyTurn is refreshed by pollTurnAndEmergencyStatus() below. Invoices
      // ALWAYS stay visible in the list regardless of turn — only the Send
      // action is gated by this flag.
      let isMyTurn = false;

      // ---------- Turn timer state ----------
      // turnEndsAt: Date object for when the current turn ends, or null if unlimited/unknown.
      // isUnlimitedTurn: true when only one employee is currently eligible, so
      // there's no one to hand the turn to — shown as "Unlimited" instead of a countdown.
      let turnEndsAt = null;
      let isUnlimitedTurn = false;

      function formatTurnRemaining() {
        if (isUnlimitedTurn) return 'Unlimited';
        if (!turnEndsAt) return '-';
        const msLeft = turnEndsAt.getTime() - Date.now();
        if (msLeft <= 0) return '0:00';
        const totalSec = Math.floor(msLeft / 1000);
        const mm = Math.floor(totalSec / 60);
        const ss = totalSec % 60;
        return mm + ':' + String(ss).padStart(2, '0');
      }

      function updateTurnTimerDisplays() {
        const pill = document.getElementById('turnTimerPill');
        if (pill) {
          if (turnEndsAt || isUnlimitedTurn) {
            pill.style.display = 'inline-block';
            pill.textContent = formatTurnRemaining();
          } else {
            pill.style.display = 'none';
          }
        }
        // Also refresh the sheet modal's timer if it's open
        const sheetTimerEl = document.getElementById('sheetTurnTimer');
        if (sheetTimerEl && document.getElementById('sheetOverlay').classList.contains('open')) {
          sheetTimerEl.textContent = formatTurnRemaining();
        }
      }
      setInterval(updateTurnTimerDisplays, 1000);

      // ---------------- Shift timer (same source as employee-home.html) ----------------
      (function shiftTimerMini(){
        fetch(`${API_BASE}/api/stock/today-shift?emp_id=${loginData.emp_id}`)
          .then(res => res.json())
          .then(info => {
            if (!info.first_login) return;
            const firstLogin = new Date(info.first_login);
            document.getElementById('shiftSinceMini').textContent = firstLogin.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

            const closedSeconds = info.closed_seconds || 0;
            const openLoginTime = info.open_login_time ? new Date(info.open_login_time) : null;
            function nowIST(){ return new Date(Date.now() + (5.5 * 60 * 60 * 1000)); }

            function update(){
              let totalSeconds = closedSeconds;
              if (openLoginTime) totalSeconds += Math.max(0, Math.floor((nowIST() - openLoginTime) / 1000));
              const totalMinutes = Math.floor(totalSeconds / 60);
              document.getElementById('shiftDurationMini').textContent = Math.floor(totalMinutes / 60) + 'h ' + (totalMinutes % 60) + 'm';
            }
            update();
            setInterval(update, 1000);
          })
          .catch(() => {});
      })();

      const toastEl = document.getElementById('toast');
      function showToast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        setTimeout(() => toastEl.classList.remove('show'), 3000);
      }

      // ---------- 24hr auto-hide tracking (frontend only) ----------
      function getCompletedMap() {
        try { return JSON.parse(localStorage.getItem('invoiceCompletedAt') || '{}'); } catch (e) { return {}; }
      }
      function setCompletedMap(map) {
        localStorage.setItem('invoiceCompletedAt', JSON.stringify(map));
      }
      function isFullyDone(inv) {
        return inv.whatsapp_status === 'delivered' && (inv.email_status === 'sent' || inv.email_status === 'failed' || !inv.customer_mobile_has_email);
      }
      function shouldHideByAge(invoiceNo, inv) {
        const map = getCompletedMap();
        if (isFullyDone(inv)) {
          if (!map[invoiceNo]) { map[invoiceNo] = Date.now(); setCompletedMap(map); }
          const ageMs = Date.now() - map[invoiceNo];
          return ageMs > 24 * 60 * 60 * 1000;
        } else if (map[invoiceNo]) {
          delete map[invoiceNo];
          setCompletedMap(map);
        }
        return false;
      }

      // ---------- Manually-removed invoices (delete icon, frontend hide) ----------
      function getRemovedSet() {
        try { return new Set(JSON.parse(localStorage.getItem('invoiceRemoved') || '[]')); } catch (e) { return new Set(); }
      }
      function addRemoved(invoiceNo) {
        const set = getRemovedSet();
        set.add(invoiceNo);
        localStorage.setItem('invoiceRemoved', JSON.stringify([...set]));
      }

      // ---------- Flag a customer's email as needing correction ----------
      function flagEmailIssue(customerMobile) {
        if (!customerMobile) return;
        fetch(`${API_BASE}/api/queue/flag-email-issue`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customer_mobile: customerMobile, shop_id: loginData.shop_id })
        }).catch(() => {});
      }

      function invoiceAgeMs(inv) {
        if (!inv.sale_date) return 0;
        return Date.now() - new Date(inv.sale_date).getTime();
      }

      function isStuck(inv) {
        if (inv.email_status === 'failed') return true;
        if (!inv.customer_mobile) return true;
        if (inv.whatsapp_status !== 'delivered' && invoiceAgeMs(inv) > STUCK_AFTER_MS) return true;
        return false;
      }

      let currentInvoices = [];
      let flaggedForEmail = new Set();

      function loadInvoices() {
        fetch(`${API_BASE}/api/queue/my-invoices/${loginData.emp_id}`)
          .then(res => res.json())
          .then(invoices => {
            currentInvoices = invoices || [];
            currentInvoices.forEach(inv => {
              if (inv.email_status === 'failed' && inv.customer_mobile && !flaggedForEmail.has(inv.invoice_no)) {
                flaggedForEmail.add(inv.invoice_no);
                flagEmailIssue(inv.customer_mobile);
              }
            });
            renderList();
          })
          .catch(() => {
            document.getElementById('invoiceRows').innerHTML =
              '<p class="empty-note">Failed to load invoices.</p>';
          });
      }

      function initials(name) {
        return (name || '?').trim().charAt(0).toUpperCase();
      }
      function avatarColor(name) {
        const themes = [
          { bg: '#eef4ff', ink: '#185fa5' },
          { bg: '#e8f7ee', ink: '#0f7c39' },
          { bg: '#fff6ec', ink: '#854f0b' },
          { bg: '#f7f1fd', ink: '#6b4fd8' }
        ];
        const idx = (name || '').charCodeAt(0) % themes.length;
        return themes[Math.max(0, idx)];
      }

      function renderList() {
        const removedSet = getRemovedSet();
        const visible = currentInvoices.filter(inv => {
          if (removedSet.has(inv.invoice_no)) return false;
          if (shouldHideByAge(inv.invoice_no, inv)) return false;
          return true;
        });

        document.getElementById('headerSub').textContent = visible.length + ' pending';
        const rowsEl = document.getElementById('invoiceRows');

        if (visible.length === 0) {
          rowsEl.innerHTML = '<p class="empty-note">No pending invoices. You\'re all caught up.</p>';
          return;
        }

        rowsEl.innerHTML = visible.map(inv => {
          const custName = inv.customer_name || 'Walk-in customer';
          const theme = avatarColor(custName);
          const time = inv.sale_date ? new Date(inv.sale_date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '-';
          const grayMode = inv.whatsapp_status === 'delivered';
          const stuck = isStuck(inv);
          // Send action is blocked when it's not the employee's turn.
          // The invoice row itself is NEVER hidden for this reason — only
          // the send icon is disabled, with a tooltip explaining why.
          const waDisabled = grayMode || !isMyTurn;
          const waTitle = grayMode ? 'Already delivered' : (!isMyTurn ? 'Not your turn' : 'Send on WhatsApp');

          let waIcon, waClass;
          if (inv.whatsapp_status === 'delivered') {
            waIcon = 'ti-circle-check'; waClass = 'status-sent';
          } else {
            waIcon = 'ti-brand-whatsapp'; waClass = 'status-wa-pending';
          }

          let emIcon, emClass;
          if (inv.email_status === 'sent') {
            emIcon = 'ti-mail-check'; emClass = 'status-sent';
          } else if (inv.email_status === 'failed') {
            emIcon = 'ti-mail-x'; emClass = 'status-failed';
          } else {
            emIcon = 'ti-mail'; emClass = 'status-em-pending';
          }

          return `
            <div class="inv-row ${grayMode ? 'gray-mode' : ''}" data-invoice="${inv.invoice_no}" onclick="openSheet('${inv.invoice_no}')">
              <div class="avatar" style="background:${theme.bg}; color:${theme.ink};">${initials(custName)}</div>
              <div class="row-mid">
                <p class="row-name">${custName}</p>
                <p class="row-meta">${inv.invoice_no} &middot; ${time}</p>
              </div>
              <div class="row-right">
                <p class="row-amt">₹${inv.total_amount}</p>
                <div class="row-status-line">
                  <span class="row-status ${waClass}"><i class="ti ${waIcon}"></i></span>
                  <span class="row-status ${emClass}"><i class="ti ${emIcon}"></i></span>
                </div>
              </div>
              <div class="row-actions">
                <button class="icon-btn wa" ${waDisabled ? 'disabled' : ''} title="${waTitle}" onclick="event.stopPropagation(); quickWhatsapp('${inv.invoice_no}', '${inv.customer_mobile || ''}')" aria-label="Send WhatsApp">
                  <i class="ti ti-brand-whatsapp"></i>
                </button>
                ${stuck ? `<button class="icon-btn del" onclick="event.stopPropagation(); removeInvoice('${inv.invoice_no}')" aria-label="Remove"><i class="ti ti-trash"></i></button>` : ''}
              </div>
            </div>
          `;
        }).join('');
      }

      function removeInvoice(invoiceNo) {
        const inv = currentInvoices.find(i => i.invoice_no === invoiceNo);
        if (inv && inv.email_status === 'failed' && inv.customer_mobile) {
          flagEmailIssue(inv.customer_mobile);
        }
        addRemoved(invoiceNo);
        renderList();
        showToast('Removed from list');

        fetch(`${API_BASE}/api/queue/hide-invoice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ invoice_no: invoiceNo })
        }).catch(() => {});
      }

      // ---------- WhatsApp message (matches original Excel/VBA cmdWhatsappExport_Click format) ----------
      function buildWhatsappMessage(inv) {
        const date = inv.sale_date ? new Date(inv.sale_date).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
        const shopName = loginData.shop_name || 'Devi Paper Plates';

        // Column layout: SNo | Item Name | Q*P | Amt — wrapped in ``` for
        // WhatsApp's fixed-width font so columns actually line up. Long
        // names wrap to a second line rather than breaking the columns.
        const NAME_WIDTH = 16;
        function padRight(str, len) {
          str = String(str);
          return str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length);
        }
        const itemLines = [];
        (inv.items || []).forEach((item, idx) => {
          const sno = String(idx + 1).padStart(2, ' ');
          const qp = `${item.quantity}*${item.selling_price}`;
          const amt = `₹${item.total_amount}`;
          let name = item.product_name || '';
          if (name.length <= NAME_WIDTH) {
            itemLines.push(`${sno} ${padRight(name, NAME_WIDTH)} ${padRight(qp, 8)} ${amt}`);
          } else {
            itemLines.push(`${sno} ${padRight(name.slice(0, NAME_WIDTH), NAME_WIDTH)} ${padRight(qp, 8)} ${amt}`);
            itemLines.push(`   ${name.slice(NAME_WIDTH)}`);
          }
        });

        const lines = [];
        lines.push(`*${shopName}*`);
        lines.push('Invoice');
        lines.push('');
        lines.push(`Customer : ${inv.customer_name || 'Walk-in customer'}`);
        lines.push(`Date       : ${date}`);
        lines.push(`Mobile    : ${inv.customer_mobile || '-'}`);
        lines.push('====');
        lines.push('```');
        lines.push(...itemLines);
        lines.push('```');
        lines.push('====');
        if (inv.discount && Number(inv.discount) > 0) {
          lines.push(`Total Discount : ₹${Number(inv.discount).toFixed(2)}`);
        }
        lines.push(`*Grand Total : ₹${inv.total_amount}*`);
        lines.push('');
        lines.push('Invoice PDF has been shared to your Email.');
        lines.push('Thank you for shopping with us.');
        lines.push('Visit Again!');
        return lines.join('\n');
      }

      function quickWhatsapp(invoiceNo, mobile) {
        // Safety check: block even if somehow triggered while disabled/stale.
        if (!isMyTurn) {
          showToast('Not your turn yet');
          return;
        }
        const inv = currentInvoices.find(i => i.invoice_no === invoiceNo);
        const cleanMobile = (mobile || '').replace(/\D/g, '');
        const msg = inv ? buildWhatsappMessage(inv) : ('Your invoice #' + invoiceNo);
        const waUrl = cleanMobile
          ? `https://wa.me/91${cleanMobile}?text=${encodeURIComponent(msg)}`
          : `https://wa.me/?text=${encodeURIComponent(msg)}`;
        window.open(waUrl, '_blank');
        openSheet(invoiceNo);
      }

      // ---------- Invoice sheet ----------
      function openSheet(invoiceNo) {
        const inv = currentInvoices.find(i => i.invoice_no === invoiceNo);
        if (!inv) return;

        const date = inv.sale_date ? new Date(inv.sale_date).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-';

        document.getElementById('sheetShop').textContent = loginData.shop_name || 'Your Shop';
        document.getElementById('sheetInvNo').textContent = inv.invoice_no;
        document.getElementById('sheetInvDate').textContent = date;
        document.getElementById('sheetCustName').textContent = inv.customer_name || 'Walk-in customer';
        document.getElementById('sheetCustPhone').textContent = inv.customer_mobile || '-';

        document.getElementById('sheetItems').innerHTML = (inv.items || []).map(item => `
          <div class="sheet-item-row">
            <span>${item.product_name} x${item.quantity}</span>
            <span>₹${item.total_amount}</span>
          </div>
        `).join('');

        document.getElementById('sheetTotal').textContent = '₹' + inv.total_amount;
        document.getElementById('sheetPayBadge').textContent = inv.payment_mode || '-';

        // Turn timer row inside the sheet — same info as the top banner,
        // shown again here since this is where the Send action actually lives.
        const turnRow = document.getElementById('sheetTurnRow');
        const turnText = document.getElementById('sheetTurnText');
        const turnTimer = document.getElementById('sheetTurnTimer');
        turnRow.style.display = 'flex';
        turnRow.className = 'sheet-turn-row ' + (isMyTurn ? 'mine' : 'notmine');
        turnText.textContent = isMyTurn ? "It's your turn" : 'Waiting for turn';
        turnTimer.textContent = formatTurnRemaining();

        const waPill = document.getElementById('sheetWaPill');
        waPill.innerHTML = inv.whatsapp_status === 'delivered'
          ? '<i class="ti ti-circle-check"></i> WhatsApp delivered'
          : '<i class="ti ti-brand-whatsapp"></i> WhatsApp pending';
        waPill.className = 'pill ' + (inv.whatsapp_status === 'delivered' ? 'pill-sent' : 'pill-pending');

        const emPill = document.getElementById('sheetEmPill');
        if (inv.email_status === 'sent') {
          emPill.innerHTML = '<i class="ti ti-mail-check"></i> Email sent';
          emPill.className = 'pill pill-sent';
        } else if (inv.email_status === 'failed') {
          emPill.innerHTML = '<i class="ti ti-mail-x"></i> Email failed';
          emPill.className = 'pill pill-failed';
        } else {
          emPill.innerHTML = '<i class="ti ti-mail"></i> Email pending';
          emPill.className = 'pill pill-pending';
        }

        renderSheetAction(inv);
        document.getElementById('sheetOverlay').classList.add('open');
      }

      function renderSheetAction(inv) {
        const area = document.getElementById('sheetActionArea');
        let html = '';

        if (inv.whatsapp_status === 'delivered') {
          html += `<button class="sheet-btn done"><i class="ti ti-check"></i> WhatsApp delivered</button>`;
        } else if (!isMyTurn) {
          // Invoice still fully visible above — only the send action is gated.
          html += `<div class="not-turn-row"><i class="ti ti-lock"></i> Not your turn yet — this invoice will unlock when it's your turn.</div>`;
        } else {
          const mobile = (inv.customer_mobile || '').replace(/\D/g, '');
          html += `
            <button class="sheet-btn wa" onclick="sendWhatsappFromSheet('${inv.invoice_no}', '${mobile}')"><i class="ti ti-brand-whatsapp"></i> Open WhatsApp</button>
            <div class="wa-confirm-row">
              <input type="checkbox" id="waConfirmCheck">
              <label for="waConfirmCheck">I've sent this invoice on WhatsApp</label>
            </div>
          `;
        }

        if (inv.email_status === 'failed') {
          html += `<div class="email-flag-row"><i class="ti ti-alert-triangle"></i> Email failed — customer email flagged for update</div>`;
        }

        if (isStuck(inv)) {
          html += `<button class="sheet-btn del" onclick="removeInvoiceFromSheet('${inv.invoice_no}')"><i class="ti ti-trash"></i> Delete from list</button>`;
        }

        area.innerHTML = html;

        const check = document.getElementById('waConfirmCheck');
        if (check) {
          check.addEventListener('change', (e) => {
            if (e.target.checked) markDelivered(inv.invoice_no);
          });
        }
      }

      function removeInvoiceFromSheet(invoiceNo) {
        removeInvoice(invoiceNo);
        closeSheet();
      }

      function sendWhatsappFromSheet(invoiceNo, mobile) {
        if (!isMyTurn) {
          showToast('Not your turn yet');
          return;
        }
        const inv = currentInvoices.find(i => i.invoice_no === invoiceNo);
        const msg = inv ? buildWhatsappMessage(inv) : ('Your invoice #' + invoiceNo);
        const waUrl = mobile
          ? `https://wa.me/91${mobile}?text=${encodeURIComponent(msg)}`
          : `https://wa.me/?text=${encodeURIComponent(msg)}`;
        window.open(waUrl, '_blank');
        fetch(`${API_BASE}/api/queue/send-whatsapp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ invoice_no: invoiceNo })
        }).catch(() => {});
      }

      function markDelivered(invoiceNo) {
        const check = document.getElementById('waConfirmCheck');
        if (check) check.disabled = true;

        fetch(`${API_BASE}/api/queue/mark-delivered`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ invoice_no: invoiceNo })
        }).then(() => {
          showToast('Marked as delivered');
          closeSheet();
          loadInvoices();
        }).catch(() => {
          if (check) check.disabled = false;
          showToast('Failed to update — try again');
        });
      }

      function closeSheet() {
        document.getElementById('sheetOverlay').classList.remove('open');
      }

      loadInvoices();
      setInterval(loadInvoices, 15000);

      // ---------- Skip Me toggle ----------
      const skipMeToggle = document.getElementById('skipMeToggle');
      let skipMeOn = false;
      let skipReminderTimer = null;

      skipMeToggle.addEventListener('change', () => {
        const turningOn = skipMeToggle.checked;

        if (turningOn) {
          fetch(`${API_BASE}/api/queue/my-invoices/${loginData.emp_id}`)
            .then(res => res.json())
            .then(invoices => {
              const pending = (invoices || []).length;
              if (pending > 0) {
                const ok = confirm(`You have ${pending} pending invoices. Turn on Skip Me anyway?`);
                if (!ok) {
                  skipMeToggle.checked = false;
                  return;
                }
              }
              setSkipMe(true);
            });
        } else {
          setSkipMe(false);
        }
      });

      function setSkipMe(value) {
        fetch(`${API_BASE}/api/queue/skip-me`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emp_id: loginData.emp_id, shop_id: loginData.shop_id, value })
        }).then(() => {
          skipMeOn = value;
          skipMeToggle.checked = value;
          showToast(value ? 'Skip Me turned on' : 'Skip Me turned off');

          if (value) {
            skipReminderTimer = setInterval(skipReminderCheck, 10 * 60 * 1000);
          } else if (skipReminderTimer) {
            clearInterval(skipReminderTimer);
            skipReminderTimer = null;
          }
        }).catch(() => {
          skipMeToggle.checked = !value;
        });
      }

      function skipReminderCheck() {
        if (!skipMeOn) return;
        fetch(`${API_BASE}/api/queue/my-invoices/${loginData.emp_id}`)
          .then(res => res.json())
          .then(invoices => {
            const list = invoices || [];
            if (list.length === 0) return;
            const emailPending = list.filter(i => i.email_status === 'pending').length;
            const waPending = list.filter(i => i.whatsapp_status === 'pending').length;
            showToast(`Skip Me still on — Pending: Email ${emailPending}, WhatsApp ${waPending}`);
          }).catch(() => {});
      }

      // ---------- Emergency toggle ----------
      const emergencyToggle = document.getElementById('emergencyToggle');
      const emergencySub = document.getElementById('emergencySub');

      emergencyToggle.addEventListener('change', () => {
        const turningOn = emergencyToggle.checked;

        fetch(`${API_BASE}/api/queue/emergency`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emp_id: loginData.emp_id, shop_id: loginData.shop_id, value: turningOn })
        }).then(res => res.json()).then(result => {
          if (turningOn) {
            if (result.success === false) {
              emergencyToggle.checked = false;
              showToast(result.message || 'No pending invoices');
              return;
            }
            emergencySub.textContent = 'Waiting for owner approval...';
          } else {
            emergencySub.textContent = 'Request priority turn';
          }
        }).catch(() => {
          emergencyToggle.checked = !turningOn;
        });
      });

      // ---------- Turn + emergency status polling ----------
      // Single poll drives both: (a) whose turn it is (isMyTurn, gates the
      // Send actions), the turn countdown/unlimited state, and (b) this
      // employee's own pending emergency request.
      let wasEmergencyPending = false;
      let wasMyTurn = false;

      function updateTurnBanner() {
        const banner = document.getElementById('turnBanner');
        const textEl = document.getElementById('turnBannerText');
        if (isMyTurn) {
          banner.className = 'turn-banner mine';
          textEl.textContent = "It's your turn — you can send invoices now.";
        } else {
          banner.className = 'turn-banner notmine';
          textEl.textContent = "Not your turn yet — invoices are visible but Send is locked.";
        }
        updateTurnTimerDisplays();
      }

      function pollTurnAndEmergencyStatus() {
        fetch(`${API_BASE}/api/queue/status/${loginData.shop_id}`)
          .then(res => res.json())
          .then(status => {
            // --- turn check ---
            const nowMyTurn = String(status.current_employee_id) === String(loginData.emp_id);
            isMyTurn = nowMyTurn;

            // --- turn timer state ---
            isUnlimitedTurn = !!status.is_unlimited;
            turnEndsAt = status.turn_ends_at ? new Date(status.turn_ends_at) : null;

            updateTurnBanner();
            if (nowMyTurn !== wasMyTurn) {
              // Turn state flipped -> re-render so Send buttons/sheet unlock or lock.
              renderList();
            }
            wasMyTurn = nowMyTurn;

            // --- emergency check (unchanged logic) ---
            const isPendingForMe = String(status.emergency_pending_for) === String(loginData.emp_id);
            if (isPendingForMe) {
              emergencyToggle.checked = true;
              emergencySub.textContent = 'Waiting for owner approval...';
              wasEmergencyPending = true;
            } else if (wasEmergencyPending) {
              wasEmergencyPending = false;
              emergencyToggle.checked = false;
              emergencySub.textContent = 'Request priority turn';
              showToast('Emergency request resolved');
              loadInvoices();
            }
          }).catch(() => {});
      }
      pollTurnAndEmergencyStatus();
      setInterval(pollTurnAndEmergencyStatus, 5000);
    </script>
  </body>

</html>
