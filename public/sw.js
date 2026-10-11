self.addEventListener("push", function (event) {
  var d = {};
  try { d = event.data.json(); } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(d.title || "LocalMart", {
      body: d.body || ""
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(clients.openWindow("/home.html"));
});
