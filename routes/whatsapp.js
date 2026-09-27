// whatsapp.js
// Combined: WhatsApp Web session manager + routes, one file.
// Each shop_id gets its own logged-in WhatsApp number (free, no paid API).

const express = require('express');
const router = express.Router();
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const pool = require('../db/pool');

const clients = {};   // shop_id -> Client instance
const state = {};     // shop_id -> { status, qr, ready }

function getState(shopId) {
  if (!state[shopId]) state[shopId] = { status: 'not_started', qr: null, ready: false };
  return state[shopId];
}

function initClient(shopId) {
  if (clients[shopId]) return clients[shopId];

  const client = new Client({
    authStrategy: new LocalAuth({ clientId: shopId }),
    puppeteer: { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] }
  });

  const s = getState(shopId);
  s.status = 'initializing';

  client.on('qr', async (qr) => {
    s.qr = await qrcode.toDataURL(qr);
    s.status = 'qr_pending';
    s.ready = false;
  });

  client.on('ready', async () => {
    try {
      const connectedNumber = client.info.wid.user; // digits only, e.g. 9199xxxxxxx
      const [rows] = await pool.query(
        `SELECT whatsapp_number FROM shop_info WHERE shop_id = ?`,
        [shopId]
      );
      const savedNumber = rows.length ? String(rows[0].whatsapp_number || '').replace(/\D/g, '') : '';
      const connectedLast10 = connectedNumber.slice(-10);
      const savedLast10 = savedNumber.slice(-10);

      if (!savedLast10 || connectedLast10 !== savedLast10) {
        s.status = 'number_mismatch';
        s.ready = false;
        s.qr = null;
        s.connectedNumber = connectedNumber;
        s.expectedNumber = savedNumber;
        await client.logout().catch(() => {});
        delete clients[shopId];
        return;
      }

      s.status = 'ready';
      s.ready = true;
      s.qr = null;
    } catch (err) {
      s.status = 'error';
      s.ready = false;
    }
  });

  client.on('disconnected', () => {
    s.status = 'disconnected';
    s.ready = false;
    delete clients[shopId];
  });

  client.on('auth_failure', () => {
    s.status = 'auth_failure';
    s.ready = false;
  });

  client.initialize();
  clients[shopId] = client;
  return client;
}

async function sendMessage(shopId, mobile, message) {
  const s = getState(shopId);
  if (!s.ready || !clients[shopId]) throw new Error('WhatsApp not connected for this shop. Scan QR first.');
  const clean = String(mobile).replace(/\D/g, '');
  await clients[shopId].sendMessage(`91${clean}@c.us`, message);
}

// ---------- ROUTES ----------

router.post('/start/:shop_id', (req, res) => {
  initClient(req.params.shop_id.trim().toUpperCase());
  res.json({ success: true, message: 'Session starting — poll /status for QR' });
});

router.get('/status/:shop_id', (req, res) => {
  const s = getState(req.params.shop_id.trim().toUpperCase());
  res.json({
    status: s.status,
    qr: s.qr,
    ready: s.ready,
    connected_number: s.connectedNumber || null,
    expected_number: s.expectedNumber || null
  });
});

router.post('/send', async (req, res) => {
  const { shop_id, mobile, message } = req.body;
  if (!shop_id || !mobile || !message) {
    return res.status(400).json({ success: false, message: 'shop_id, mobile, message required' });
  }
  try {
    await sendMessage(shop_id.trim().toUpperCase(), mobile, message);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/logout/:shop_id', (req, res) => {
  const shopId = req.params.shop_id.trim().toUpperCase();
  if (clients[shopId]) { clients[shopId].logout().catch(() => {}); delete clients[shopId]; }
  delete state[shopId];
  res.json({ success: true });
});

module.exports = router;

/*
SETUP:
1. npm install whatsapp-web.js qrcode
2. In server.js: app.use('/api/whatsapp', require('./whatsapp'));
3. Flow: POST /start/:shop_id -> GET /status/:shop_id (shows qr until ready:true) -> POST /send {shop_id, mobile, message}
*/
