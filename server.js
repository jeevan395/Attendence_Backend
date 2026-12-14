require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const mysql = require('mysql2/promise');
const { getAuth } = require('./auth');
const summaryRoutes = require('./routes/summary');
const liveRoutes = require('./routes/live');
const testRoutes = require('./routes/test');
const salesRoutes = require('./routes/sales');
const stockRoutes = require('./routes/stock');
const adminRoutes = require('./routes/admin');
const { startWatcher } = require('./sockets/watcher');

const app = express();

// ---- Home page opens first (must stay ABOVE express.static) ----
app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.sendFile(path.join(__dirname, 'public', 'home.html'));
});

app.use(express.static('public', {
  etag: false,
  lastModified: false,
  setHeaders: (res, path) => {
    if (path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ---- Login check for every /api request ----
const OPEN_PATHS = [
  '/health',
  '/shop/verify',
  '/marketplace',
  '/stock/check-mobile',
  '/stock/verify-password',
  '/stock/logout',
  '/admin',
  '/tomato', // NEW
  '/crops',
  '/markets', // NEW: market locations (protected by secret)
  '/weather' // NEW: weather alerts open without login
];

function requireLogin(req, res, next) {
  const p = req.path;
  if (OPEN_PATHS.some(x => p === x || p.startsWith(x + '/'))) return next();

  const auth = getAuth(req);
  if (!auth) {
    return res.status(401).json({ error: 'Please log in again', logged_in: false });
  }

  const sent = [req.query && req.query.shop_id, req.body && req.body.shop_id]
    .filter(v => v !== undefined && v !== null && v !== '')
    .map(v => String(v).trim().toUpperCase());
  if (sent.some(s => s !== auth.shop_id)) {
    return res.status(403).json({ error: 'Not allowed for this shop' });
  }

  const m = p.match(/^\/queue\/emergency-request\/([^/]+)/);
  if (m) {
    let seg = m[1];
    try { seg = decodeURIComponent(seg); } catch (e) {}
    if (seg.trim().toUpperCase() !== auth.shop_id) {
      return res.status(403).json({ error: 'Not allowed for this shop' });
    }
  }

  req.auth = auth;
  next();
}
app.use('/api', requireLogin);

app.use('/api/customers', require('./routes/customers'));
app.use('/api/summary', summaryRoutes);
app.use('/api/live', liveRoutes);
app.use('/api/test', testRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/queue', require('./routes/queue'));
app.use('/api/heartbeat', require('./routes/heartbeat'));
app.use('/api/owner-home-summary', require('./routes/owner-home'));
app.use('/api/products', require('./routes/products'));
const marketplaceRoutes = require('./routes/marketplace');
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/whatsapp', require('./routes/whatsapp'));
app.use('/api/tomato', require('./routes/tomato')); // NEW
app.use('/api/crops', require('./routes/crops'));
app.use('/api/markets', require('./routes/markets')); // NEW: market locations
app.use('/api/weather', require('./routes/weather')); // NEW: weather alerts

// ---- Shop ID check (added directly here, no separate route file) ----
const shopPool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 4000,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  waitForConnections: true,
  connectionLimit: 10,
});

app.post('/api/shop/verify', async (req, res) => {
  const { shopId } = req.body;

  if (!shopId || typeof shopId !== 'string') {
    return res.status(400).json({ ok: false, error: 'Shop ID is required.' });
  }

  try {
    const [rows] = await shopPool.query(
      'SELECT shop_id, shop_name, address, status FROM shop_info WHERE shop_id = ? LIMIT 1',
      [shopId.trim().toUpperCase()]
    );

    if (rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Shop ID not found.' });
    }

    const shop = rows[0];

    if (shop.status !== 'active') {
      return res.status(403).json({ ok: false, error: 'This shop is not active.' });
    }

    return res.json({
      ok: true,
      shop: { shopId: shop.shop_id, name: shop.shop_name, address: shop.address },
    });
  } catch (err) {
    console.error('Shop verify error:', err);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Try again.' });
  }
});
// ---- end of shop ID check ----

app.get('/api/health', (req, res) => res.json({ ok: true }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  socket.on('disconnect', () => console.log('Client disconnected:', socket.id));
});
startWatcher(io);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  if (process.env.RENDER_EXTERNAL_URL) {
    setInterval(function () {
      fetch(process.env.RENDER_EXTERNAL_URL + '/api/health').catch(function () {});
    }, 4 * 60 * 1000);
  }
});
