(function () {
  var TOKEN_KEY = "lm_token";
  function tok() { try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; } }

  var css = document.createElement("style");
  css.textContent =
    ".pn-bell{position:fixed;right:16px;bottom:18px;width:54px;height:54px;border-radius:50%;border:0;background:#f5b800;color:#17231c;font-size:24px;box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:40;cursor:pointer}" +
    ".pn-bell.on{background:#3FA34D;color:#fff}" +
    ".pn-toast{position:fixed;left:16px;right:16px;bottom:86px;background:#0d4d2b;color:#fff;padding:12px 14px;border-radius:12px;font:500 13px sans-serif;z-index:41;display:none}";
  document.head.appendChild(css);

  var btn = document.createElement("button");
  btn.className = "pn-bell";
  btn.setAttribute("aria-label", "Notifications");
  btn.innerHTML = "&#128276;";
  document.body.appendChild(btn);

  var toastEl = document.createElement("div");
  toastEl.className = "pn-toast";
  document.body.appendChild(toastEl);
  var tt;
  function toast(t) {
    toastEl.textContent = t;
    toastEl.style.display = "block";
    clearTimeout(tt);
    tt = setTimeout(function () { toastEl.style.display = "none"; }, 4000);
  }

  function b64(s) {
    var p = "=".repeat((4 - (s.length % 4)) % 4);
    var raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function supported() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }

  function send(sub) {
    return fetch("/api/marketplace/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok() },
      body: JSON.stringify({ subscription: sub.toJSON() })
    });
  }

  function getReg() {
    return navigator.serviceWorker.register("/sw.js").then(function () {
      return navigator.serviceWorker.ready;
    });
  }

  function subscribe() {
    return Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") { toast("Notifications were not allowed"); return; }
      return fetch("/api/marketplace/push/key").then(function (r) { return r.json(); }).then(function (k) {
        return getReg().then(function (reg) {
          return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: b64(k.key)
          });
        });
      }).then(function (sub) {
        return send(sub).then(function (r) {
          if (!r.ok) { toast("Could not turn on. Try again."); return; }
          btn.classList.add("on");
          toast("Notifications are on");
        });
      });
    }).catch(function () { toast("Could not turn on. Try again."); });
  }

  function unsubscribe() {
    return getReg().then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (sub) return sub.unsubscribe();
    }).then(function () {
      btn.classList.remove("on");
      toast("Notifications turned off");
    }).catch(function () {});
  }

  var cap = window.Capacitor;
  var isApp = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  var PN = isApp && cap.Plugins && cap.Plugins.PushNotifications;

  function appSend(token, remove) {
    return fetch("/api/marketplace/push/app-token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok() },
      body: JSON.stringify({ token: token, remove: remove })
    }).then(function (r) { if (!r.ok) throw new Error(); });
  }

  if (PN) {
    PN.addListener("registration", function (t) {
      appSend(t.value).then(function () {
        localStorage.setItem("lm_fcm", t.value);
        btn.classList.add("on");
      }).catch(function () { toast("Could not turn on. Try again."); });
    });
    PN.addListener("registrationError", function () { toast("Could not turn on. Try again."); });
    PN.addListener("pushNotificationActionPerformed", function (a) {
      var url = a.notification.data && a.notification.data.url;
      if (url) location.href = url;
    });
  }

  function appOn() {
    PN.requestPermissions().then(function (p) {
      if (p.receive === "granted") PN.register();
      else toast("Notifications were not allowed");
    });
  }

  function appOff() {
    appSend(localStorage.getItem("lm_fcm"), true).then(function () {
      localStorage.removeItem("lm_fcm");
      btn.classList.remove("on");
      toast("Notifications turned off");
    }).catch(function () { toast("Try again."); });
  }

  btn.addEventListener("click", function () {
    if (PN) {
      if (btn.classList.contains("on")) appOff();
      else if (window.requireLogin) window.requireLogin(appOn);
      else appOn();
      return;
    }
    if (!supported()) {
      toast("On iPhone: tap Share, then Add to Home Screen, then open the app from there.");
      return;
    }
    if (btn.classList.contains("on")) { unsubscribe(); return; }
    if (window.requireLogin) window.requireLogin(subscribe);
    else subscribe();
  });

  if (PN && tok() && localStorage.getItem("lm_fcm")) PN.register();

  if (supported() && Notification.permission === "granted") {
    getReg().then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) return;
      btn.classList.add("on");
      if (tok()) send(sub).catch(function () {});
    }).catch(function () {});
  }
})();
