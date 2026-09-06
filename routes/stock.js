const express = require("express");
const router = express.Router();
const pool = require("../db/pool");

router.get("/", async (req, res) => {
  try {
    const { search, minQty, maxQty, source } = req.query;

    let query = `SELECT product_name, batch_info, selling_price, expire_date, shop_id,
       J1_Qty, J2_Qty, j1_available, j2_available,
       (COALESCE(j1_available,0) + COALESCE(j2_available,0)) AS available_qty
FROM stock_live_status
WHERE batch_status = 'ACTIVE' AND (COALESCE(j1_available,0) + COALESCE(j2_available,0)) > 0
    `;
    const params = [];

    if (search) {
      query += " AND product_name LIKE ?";
      params.push(`%${search}%`);
    }
    if (minQty) {
      query += " AND available_qty >= ?";
      params.push(Number(minQty));
    }
    if (maxQty) {
      query += " AND available_qty <= ?";
      params.push(Number(maxQty));
    }
    if (source) {
      const sources = source.split(',').map(s => s.trim());
      const conditions = [];
      if (sources.includes("J1")) conditions.push("j1_available > 0");
      if (sources.includes("J2")) conditions.push("j2_available > 0");
      if (conditions.length) query += ` AND (${conditions.join(' OR ')})`;
    }

    query += " ORDER BY product_name ASC";

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error("Error fetching stock:", err);
    res.status(500).json({ error: "Failed to fetch stock data" });
  }
});

module.exports = router;
