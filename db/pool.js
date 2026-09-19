const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 4000,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  timezone: '+05:30',
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2' } : undefined
});

// PERMANENT FIX: force every pooled connection's SQL session to run in
// IST (+05:30). Without this, NOW()/CURDATE() on TiDB Cloud run in the
// server's default session timezone (UTC), while the driver's
// `timezone: '+05:30'` option above assumes stored values are already
// IST — causing every read to be shifted ~5.5 hours off from real time.
// Setting the session time_zone here makes NOW() itself return real IST,
// so it now matches what the driver expects on the way back out.
pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+05:30'");
});

module.exports = pool;
