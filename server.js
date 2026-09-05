require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const summaryRoutes = require('./routes/summary');
const liveRoutes = require('./routes/live');
const testRoutes = require('./routes/test');
const salesRoutes = require('./routes/sales');
const stockRoutes = require('./routes/stock');
const { startWatcher } = require('./sockets/watcher');
const app = express();
app.use(express.static('public'));
app.use(cors());
app.use(express.json());
app.use('/api/summary', summaryRoutes);
app.use('/api/live', liveRoutes);
app.use('/api/test', testRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/stock', stockRoutes);
const marketplaceRoutes = require('./routes/marketplace');
app.use('/api/marketplace', marketplaceRoutes);
app.get('/api/health', (req, res) => res.json({ ok: true }));
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' } // tighten this to your frontend's actual origin in production
});
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  socket.on('disconnect', () => console.log('Client disconnected:', socket.id));
});
startWatcher(io);
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
