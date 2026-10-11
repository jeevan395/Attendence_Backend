self.addEventListener("push", function (event) {
  var d = {};
  try { d = event.data.json(); } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(d.title || "LocalMart", {
            body: d.body || "",
      icon: "/icon-192.png",
      badge: "/badge-72.png",
      data: { url: d.url || "/home.html" }
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var u = (event.notification.data && event.notification.data.url) || "/home.html";
  event.waitUntil(clients.openWindow(u));
});
