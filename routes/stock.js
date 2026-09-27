const express = require("express");
const router = express.Router();
const pool = require("../db/pool");
const { setLoginCookie } = require("../auth");

// ===== MULTI-LOCATION HELPERS =====
async function getShopLocations(conn, shopId) {
  const [rows] = await conn.query(
    `SELECT location_code FROM locations WHERE shop_id = ? ORDER BY location_code`,
    [shopId]
  );
  return rows.map(r => String(r.location_code).trim().toUpperCase());
}

// Returns { error } or { splits: { J1: 10, J2: 20, ... } } covering EVERY location of the shop
function buildSplits(body, qty, splitMode, locationCodes) {
  if (!locationCodes.length) return { error: "This shop has no locations set up" };

  const input = {};
  if (Array.isArray(body.splits)) {
    body.splits.forEach(s => {
      input[String(s.location_code || "").trim().toUpperCase()] = Number(s.qty);
    });
  } else {
    // old page still sends j1 / j2
    if (body.j1 !== undefined && body.j1 !== "") input.J1 = Number(body.j1);
    if (body.j2 !== undefined && body.j2 !== "") input.J2 = Number(body.j2);
  }

  for (const code of Object.keys(input)) {
    if (!locationCodes.includes(code)) return { error: `Unknown location "${code}" for this shop` };
    if (isNaN(input[code]) || input[code] < 0) return { error: `Invalid quantity for ${code}` };
  }

  const splits = {};
  let sum = 0;
  locationCodes.forEach(code => {
    splits[code] = splitMode === "Full Sharing" ? qty : (input[code] || 0);
    sum += splits[code];
  });

  if (splitMode !== "Full Sharing" && Math.abs(sum - qty) > 0.0001) {
    return { error: `Location quantities total (${sum}) must equal Quantity (${qty}).` };
  }
  return { splits };
}

// ============================================================
// GET /api/stock  -> live stock list (unchanged from your original)
// ============================================================
router.get("/", async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: "shop_id is required" });
const shopId = req.query.shop_id.trim().toUpperCase();
    const { search, minQty, maxQty, source } = req.query;
    let query = `
      SELECT se.sno, se.barcode, se.batch_no, se.product_name, se.quantity,
             se.purchasing_price, se.selling_price, se.manufacturing_date,
             se.expire_date, se.split_mode, se.j1, se.j2,
             sls.available_qty, sls.j1_available, sls.j2_available,
             sls.batch_status, sls.Product_Image
      FROM stock_entries se
      JOIN stock_live_status sls
        ON se.barcode = sls.barcode AND se.batch_no = sls.batch_info AND se.shop_id = sls.shop_id
      WHERE se.shop_id = ?
    `;
    const params = [shopId];
    if (search) {
      query += " AND (LOWER(se.product_name) LIKE LOWER(?) OR se.barcode LIKE ?)";
      params.push(`%${search}%`, `%${search}%`);
    }
    if (minQty) { query += " AND sls.available_qty >= ?"; params.push(Number(minQty)); }
    if (maxQty) { query += " AND sls.available_qty <= ?"; params.push(Number(maxQty)); }
       if (source) {
      const sources = source.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      if (sources.length) {
        query += ` AND EXISTS (
          SELECT 1 FROM stock_location_split sp
          WHERE sp.barcode = se.barcode AND sp.batch_no = se.batch_no
            AND sp.shop_id = se.shop_id AND sp.available_qty > 0
            AND sp.location_code IN (${sources.map(() => '?').join(',')})
        )`;
        params.push(...sources);
      }
    }
    query += " ORDER BY se.product_name ASC";
        const [rows] = await pool.query(query, params);
    const [splitRows] = await pool.query(
      `SELECT barcode, batch_no, location_code, assigned_qty, available_qty
       FROM stock_location_split WHERE shop_id = ?`,
      [shopId]
    );
    const byBatch = {};
    splitRows.forEach(s => {
      const k = s.barcode + '||' + s.batch_no;
      (byBatch[k] = byBatch[k] || []).push({
        location_code: s.location_code,
        assigned_qty: Number(s.assigned_qty) || 0,
        available_qty: Number(s.available_qty) || 0
      });
    });
    rows.forEach(r => { r.splits = byBatch[r.barcode + '||' + r.batch_no] || []; });
    res.json(rows);
  } catch (err) {
    console.error("Error fetching stock:", err);
    res.status(500).json({ error: "Failed to fetch stock data" });
  }
});

// ============================================================
// GET /api/stock/next-batch?shop_id=BSS001
// Returns the highest existing batch number, so the UI can show
// "Last batch: B008" and the owner knows what to continue from.
// ============================================================
router.get("/next-batch", async (req, res) => {
  try {
   if (!req.query.shop_id) return res.status(400).json({ error: "shop_id is required" });
const shopId = req.query.shop_id.trim().toUpperCase();
    const [rows] = await pool.query(
      `SELECT batch_no FROM stock_entries
       WHERE shop_id = ? AND batch_no REGEXP '^[A-Za-z]+[0-9]+$'
       ORDER BY CAST(SUBSTRING(batch_no, 2) AS UNSIGNED) DESC
       LIMIT 1`,
      [shopId]
    );

    const lastBatch = rows.length > 0 ? rows[0].batch_no : null;
    res.json({ last_batch: lastBatch });
  } catch (err) {
    console.error("Error fetching last batch:", err);
    res.status(500).json({ error: "Failed to fetch last batch number" });
  }
});

// ============================================================
// POST /api/stock  -> add a new stock entry
// Validates required fields, blocks duplicate barcode+batch,
// writes to stock_entries + stock_entries_audit + stock_live_status
// ============================================================
router.post("/", async (req, res) => {
  const conn = await pool.getConnection();
  try {
        if (!req.body.shop_id) { conn.release(); return res.status(400).json({ error: "shop_id is required" }); }
    const shopId = req.body.shop_id.trim().toUpperCase();
        const {
      barcode, product_name, quantity, purchasing_price, selling_price,
      batch_no, units, manufacturing_date, split_mode, j1, j2
    } = req.body;
        let { expire_date } = req.body;
    if (!expire_date) expire_date = null;

        const isNursery = shopId.startsWith('NUR');

    // ---- Required field validation ----
        const required = isNursery
      ? { barcode, product_name, quantity, purchasing_price, selling_price, batch_no, split_mode }
      : { barcode, product_name, quantity, purchasing_price, selling_price, batch_no, expire_date, split_mode };    const missing = Object.entries(required)
      .filter(([, v]) => v === undefined || v === null || v === "")
      .map(([k]) => k);

    if (missing.length > 0) {
      conn.release();
      return res.status(400).json({ error: `Missing required fields: ${missing.join(", ")}` });
    }

        const qty = Number(quantity);
    const pp = Number(purchasing_price);
    const sp = Number(selling_price);
    const totalPurchasedPrice = qty * pp;

    if (isNaN(qty) || qty <= 0) {
      conn.release();
      return res.status(400).json({ error: "Valid Quantity is required" });
    }

    // ---- Split per location (works for any number of locations) ----
    const locationCodes = await getShopLocations(conn, shopId);
    const built = buildSplits(req.body, qty, split_mode, locationCodes);
    if (built.error) {
      conn.release();
      return res.status(400).json({ error: built.error });
    }
    const splits = built.splits;
    // old j1/j2 columns are still filled for now (backup)
    const j1Qty = splits.J1 || 0;
    const j2Qty = splits.J2 || 0;

    // ---- Duplicate check: same barcode + batch already exists in stock_live_status ----
    const [dupRows] = await conn.query(
      `SELECT barcode FROM stock_live_status WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
      [barcode, batch_no, shopId]
    );
    if (dupRows.length > 0) {
      conn.release();
      return res.status(409).json({ error: `Batch "${batch_no}" already exists for this product. Use a different batch number.` });
    }

    await conn.beginTransaction();

    // ---- 1. Insert into stock_entries ----
    const [insertResult] = await conn.query(
      `INSERT INTO stock_entries
        (entry_date, barcode, product_name, quantity, purchasing_price, selling_price,
         total_purchased_price, batch_no, units, manufacturing_date, expire_date,
         split_mode, j1, j2, status, shop_id)
       VALUES (CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Synced', ?)`,
      [barcode, product_name, qty, pp, sp, totalPurchasedPrice, batch_no,
       units || '', manufacturing_date || null, expire_date, split_mode, j1Qty, j2Qty, shopId]
    );

    // ---- 2. Insert into stock_entries_audit ----
    await conn.query(
      `INSERT INTO stock_entries_audit
        (action_type, new_sno, new_entry_date, new_barcode, new_product_name, new_quantity,
         new_purchasing_price, new_selling_price, new_total_purchased_price, new_batch_no,
         new_units, new_manufacturing_date, new_expire_date, new_split_mode, new_j1, new_j2,
         new_status, shop_id)
       VALUES ('INSERT', ?, CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Synced', ?)`,
      [insertResult.insertId, barcode, product_name, qty, pp, sp, totalPurchasedPrice,
       batch_no, units || '', manufacturing_date || null, expire_date, split_mode, j1Qty, j2Qty, shopId]
    );

    // ---- 3. Get product image + kgs/ltr from product_info for the live status row ----
    const [prodRows] = await conn.query(
      `SELECT product_image, units, category, discount_percent FROM product_info WHERE barcode = ? AND shop_id = ?`,
      [barcode, shopId]
    );
    const productImage = prodRows.length > 0 ? prodRows[0].product_image : null;
    const category = prodRows.length > 0 ? prodRows[0].category : null;
    const discountPercent = prodRows.length > 0 ? Number(prodRows[0].discount_percent) || 0 : 0;
    const kgsLtr = units || (prodRows.length > 0 ? prodRows[0].units : '');

    // ---- 4. Insert into stock_live_status ----
    await conn.query(
      `INSERT INTO stock_live_status
        (barcode, entry_date, product_name, kgs_ltr, purchasing_price, batch_info,
         manufacturing_date, expire_date, split_mode, J1_Qty, J2_Qty, selling_price,
         j1_available, j2_available, batch_status, available_qty, removed_qty,
         Product_Image, category, discount_percent, shop_id)
       VALUES (?, CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, 0, ?, ?, ?, ?)`,
      [barcode, product_name, kgsLtr, pp, batch_no, manufacturing_date || null, expire_date,
       split_mode, j1Qty, j2Qty, sp, j1Qty, j2Qty, qty,
       productImage ? JSON.stringify(productImage) : null, category, discountPercent, shopId]
    );

        // ---- 5. Insert one row per location into stock_location_split ----
    for (const code of Object.keys(splits)) {
      await conn.query(
        `INSERT INTO stock_location_split
          (barcode, batch_no, shop_id, location_code, assigned_qty, available_qty)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [barcode, batch_no, shopId, code, splits[code], splits[code]]
      );
    }

    await conn.commit();
    conn.release();
    res.json({ success: true, message: "Stock entry saved", sno: insertResult.insertId });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error("Error saving stock entry:", err);
    res.status(500).json({ error: "Failed to save stock entry" });
  }
});

// ============================================================
// ============================================================
// PUT /api/stock/:sno  -> edit stock entry (any number of locations)
// ============================================================
router.put("/:sno", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { sno } = req.params;
    if (!req.body.shop_id) { conn.release(); return res.status(400).json({ error: "shop_id is required" }); }
    const shopId = req.body.shop_id.trim().toUpperCase();
    const splitMode = req.body.split_mode;
    const newQuantity = Number(req.body.quantity);
    const newExpireDate = req.body.expire_date || null;
    if (!splitMode || isNaN(newQuantity) || newQuantity <= 0) {
      conn.release();
      return res.status(400).json({ error: "Valid Quantity and Split Mode are required" });
    }

    // ---- Split per location (works for any number of locations) ----
    const locationCodes = await getShopLocations(conn, shopId);
    const built = buildSplits(req.body, newQuantity, splitMode, locationCodes);
    if (built.error) {
      conn.release();
      return res.status(400).json({ error: built.error });
    }
    const splits = built.splits;
    // old j1/j2 columns are still filled for now (backup)
    const newJ1 = splits.J1 || 0;
    const newJ2 = splits.J2 || 0;

    const [rows] = await conn.query(
      `SELECT * FROM stock_entries WHERE sno = ? AND shop_id = ?`, [sno, shopId]
    );
    if (rows.length === 0) { conn.release(); return res.status(404).json({ error: "Stock entry not found" }); }
    const oldEntry = rows[0];

    // ---- Sold per location (from sales.split_side) ----
    const [soldRows] = await conn.query(
      `SELECT split_side, COALESCE(SUM(quantity),0) AS sold
       FROM sales WHERE barcode = ? AND batch_no = ? AND shop_id = ?
       GROUP BY split_side`,
      [oldEntry.barcode, oldEntry.batch_no, shopId]
    );
    const sold = {};
    let totalSold = 0;
    soldRows.forEach(r => {
      const code = String(r.split_side || "").trim().toUpperCase();
      sold[code] = Number(r.sold);
      totalSold += Number(r.sold);
    });

    for (const code of Object.keys(splits)) {
      if (splits[code] < (sold[code] || 0)) {
        conn.release();
        return res.status(400).json({ error: `${code} cannot go below ${sold[code]} (already sold from ${code}).` });
      }
    }

    const newTotalPurchasedPrice = newQuantity * oldEntry.purchasing_price;
    const avail = {};
    let sumAvail = 0;
    Object.keys(splits).forEach(code => {
      avail[code] = splits[code] - (sold[code] || 0);
      sumAvail += avail[code];
    });
    const newJ1Available = avail.J1 || 0;
    const newJ2Available = avail.J2 || 0;
    const newAvailableQty = splitMode === "Full Sharing"
      ? newQuantity - totalSold
      : sumAvail;

    await conn.beginTransaction();

    if (newExpireDate) {
      await conn.query(
        `UPDATE stock_entries SET quantity = ?, total_purchased_price = ?, split_mode = ?, j1 = ?, j2 = ?, expire_date = ? WHERE sno = ? AND shop_id = ?`,
        [newQuantity, newTotalPurchasedPrice, splitMode, newJ1, newJ2, newExpireDate, sno, shopId]
      );
    } else {
      await conn.query(
        `UPDATE stock_entries SET quantity = ?, total_purchased_price = ?, split_mode = ?, j1 = ?, j2 = ? WHERE sno = ? AND shop_id = ?`,
        [newQuantity, newTotalPurchasedPrice, splitMode, newJ1, newJ2, sno, shopId]
      );
    }
    await conn.query(
      `INSERT INTO stock_entries_audit
        (action_type, old_sno, old_quantity, old_j1, old_j2,
         new_sno, new_quantity, new_j1, new_j2, shop_id)
       VALUES ('UPDATE', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [oldEntry.sno, oldEntry.quantity, oldEntry.j1, oldEntry.j2,
       oldEntry.sno, newQuantity, newJ1, newJ2, shopId]
    );

    if (newExpireDate) {
      await conn.query(
        `UPDATE stock_live_status
         SET available_qty = ?, j1_available = ?, j2_available = ?, J1_Qty = ?, J2_Qty = ?, split_mode = ?, expire_date = ?
         WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
        [newAvailableQty, newJ1Available, newJ2Available, newJ1, newJ2, splitMode, newExpireDate,
         oldEntry.barcode, oldEntry.batch_no, shopId]
      );
    } else {
      await conn.query(
        `UPDATE stock_live_status
         SET available_qty = ?, j1_available = ?, j2_available = ?, J1_Qty = ?, J2_Qty = ?, split_mode = ?
         WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
        [newAvailableQty, newJ1Available, newJ2Available, newJ1, newJ2, splitMode,
         oldEntry.barcode, oldEntry.batch_no, shopId]
      );
    }

    // ---- Rewrite this batch's rows in stock_location_split ----
    await conn.query(
      `DELETE FROM stock_location_split WHERE barcode = ? AND batch_no = ? AND shop_id = ?`,
      [oldEntry.barcode, oldEntry.batch_no, shopId]
    );
    for (const code of Object.keys(splits)) {
      await conn.query(
        `INSERT INTO stock_location_split
          (barcode, batch_no, shop_id, location_code, assigned_qty, available_qty)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [oldEntry.barcode, oldEntry.batch_no, shopId, code, splits[code], avail[code]]
      );
    }

    await conn.commit();
    conn.release();
    res.json({ success: true, j1_available: newJ1Available, j2_available: newJ2Available });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error("Error updating stock entry:", err);
    res.status(500).json({ error: "Failed to update stock entry" });
  }
});

// ============================================================
// PUT /api/stock/:sno/extend-expiry -> extend expiry, reactivate batch
// ============================================================
router.put("/:sno/extend-expiry", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { sno } = req.params;
    if (!req.body.shop_id) { conn.release(); return res.status(400).json({ error: "shop_id is required" }); }
    const shopId = req.body.shop_id.trim().toUpperCase();
    const { expire_date } = req.body;

    if (!expire_date) {
      conn.release();
      return res.status(400).json({ error: "expire_date is required" });
    }

    const [rows] = await conn.query(
      `SELECT * FROM stock_entries WHERE sno = ? AND shop_id = ?`, [sno, shopId]
    );
    if (rows.length === 0) { conn.release(); return res.status(404).json({ error: "Stock entry not found" }); }
    const entry = rows[0];

    await conn.beginTransaction();

    await conn.query(
      `UPDATE stock_entries SET expire_date = ? WHERE sno = ? AND shop_id = ?`,
      [expire_date, sno, shopId]
    );

    await conn.query(
      `UPDATE stock_live_status
       SET expire_date = ?, batch_status = 'ACTIVE',
           available_qty = ?, j1_available = J1_Qty, j2_available = J2_Qty, removed_qty = 0
       WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
      [expire_date, entry.quantity, entry.barcode, entry.batch_no, shopId]
    );

    await conn.query(
      `UPDATE stock_location_split SET available_qty = assigned_qty
       WHERE barcode = ? AND batch_no = ? AND shop_id = ?`,
      [entry.barcode, entry.batch_no, shopId]
    );

    await conn.commit();
    conn.release();
    res.json({ success: true, message: "Expiry extended, batch is now Active" });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error("Error extending expiry:", err);
    res.status(500).json({ error: "Failed to extend expiry" });
  }
});

// ============================================================
// PUT /api/stock/:sno/remove -> mark batch as Removed
// ============================================================
router.put("/:sno/remove", async (req, res) => {
  const conn = await pool.getConnection();
  try {
        const { sno } = req.params;
        if (!req.body.shop_id) { conn.release(); return res.status(400).json({ error: "shop_id is required" }); }
    const shopId = req.body.shop_id.trim().toUpperCase();

    const [rows] = await conn.query(
      `SELECT * FROM stock_entries WHERE sno = ? AND shop_id = ?`, [sno, shopId]
    );
    if (rows.length === 0) { conn.release(); return res.status(404).json({ error: "Stock entry not found" }); }
    const entry = rows[0];

    const [liveRows] = await conn.query(
      `SELECT available_qty FROM stock_live_status WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
      [entry.barcode, entry.batch_no, shopId]
    );
    if (liveRows.length === 0) { conn.release(); return res.status(404).json({ error: "Live status not found" }); }
    const currentAvailable = liveRows[0].available_qty;

    await conn.beginTransaction();

    await conn.query(
      `UPDATE stock_live_status
       SET batch_status = 'REMOVED', removed_qty = ?, available_qty = 0, j1_available = 0, j2_available = 0
       WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
      [currentAvailable, entry.barcode, entry.batch_no, shopId]
    );

    await conn.query(
      `UPDATE stock_location_split SET available_qty = 0
       WHERE barcode = ? AND batch_no = ? AND shop_id = ?`,
      [entry.barcode, entry.batch_no, shopId]
    );

   
    await conn.commit();
    conn.release();
    res.json({ success: true, message: "Batch marked as Removed" });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error("Error removing batch:", err);
    res.status(500).json({ error: "Failed to remove batch" });
  }
});
// ============================================================
// DELETE /api/stock/:sno  -> delete a stock entry
// ============================================================
router.delete("/:sno", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { sno } = req.params;
       if (!req.query.shop_id) { conn.release(); return res.status(400).json({ error: "shop_id is required" }); }
    const shopId = req.query.shop_id.trim().toUpperCase();

    const [rows] = await conn.query(
      `SELECT * FROM stock_entries WHERE sno = ? AND shop_id = ?`, [sno, shopId]
    );
    if (rows.length === 0) { conn.release(); return res.status(404).json({ error: "Stock entry not found" }); }
    const old = rows[0];

    await conn.beginTransaction();

        await conn.query(`DELETE FROM stock_entries WHERE sno = ? AND shop_id = ?`, [sno, shopId]);
    await conn.query(
      `DELETE FROM stock_location_split WHERE barcode = ? AND batch_no = ? AND shop_id = ?`,
      [old.barcode, old.batch_no, shopId]
    );
    await conn.query(
      `DELETE FROM stock_live_status WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
      [old.barcode, old.batch_no, shopId]
    );
    await conn.query(
      `INSERT INTO stock_entries_audit
        (action_type, old_sno, old_barcode, old_product_name, old_quantity, old_batch_no, shop_id)
       VALUES ('DELETE', ?, ?, ?, ?, ?, ?)`,
      [old.sno, old.barcode, old.product_name, old.quantity, old.batch_no, shopId]
    );

    await conn.commit();
    conn.release();
    res.json({ success: true });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error("Error deleting stock entry:", err);
    res.status(500).json({ error: "Failed to delete stock entry" });
  }
});

// ============================================================
// LOGIN: STEP 1 - check mobile number -> return name + role
// ============================================================
router.post("/check-mobile", async (req, res) => {
  try {
    const { contact_no } = req.body;
    if (!contact_no) return res.status(400).json({ error: "Mobile number required" });

    const [rows] = await pool.query(
      `SELECT emp_id, emp_name, role FROM employees WHERE contact_no = ? AND is_deleted = 0`,
      [contact_no]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Mobile number not found" });

    res.json({ emp_name: rows[0].emp_name, role: rows[0].role });
  } catch (err) {
    console.error("check-mobile error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// LOGIN: STEP 2 - check emp_id + password -> return shop info
// ============================================================
router.post("/verify-password", async (req, res) => {
  try {
    const { contact_no, emp_id, password } = req.body;
    if (!contact_no || !emp_id || !password) {
      return res.status(400).json({ error: "Missing fields" });
    }

    const [rows] = await pool.query(
      `SELECT * FROM employees WHERE contact_no = ? AND emp_id = ? AND password = ? AND is_deleted = 0`,
      [contact_no, emp_id, password]
    );
    if (rows.length === 0) return res.status(401).json({ error: "Invalid EMP ID or password" });

    const emp = rows[0];
        if (Number(emp.is_logged_in) === 1) {
  return res.status(403).json({ error: "This employee is already logged in elsewhere" });
}
    const [shopRows] = await pool.query(
      `SELECT shop_id, shop_name, status FROM shop_info WHERE shop_id = ?`,
      [emp.shop_id]
    );
    const shop = shopRows[0];
    if (!shop || String(shop.status).toLowerCase() !== 'active') {
      return res.status(403).json({ error: "This shop is currently inactive. Please contact support." });
    }
    setLoginCookie(res, {
      emp_id: emp.emp_id,
      shop_id: String(shop.shop_id).trim().toUpperCase(),
      role: emp.role
    });
    if (emp.role === "Owner") {
      return res.json({
        role: "Owner",
        emp_id: emp.emp_id,
        emp_name: emp.emp_name,
        shop_id: shop.shop_id,
        shop_name: shop.shop_name
      });
    } else {
      return res.json({
        role: "Employee",
        emp_id: emp.emp_id,
        emp_name: emp.emp_name,
        shop_name: shop.shop_name,
        shop_id: emp.shop_id
      });
    }
  } catch (err) {
    console.error("verify-password error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// LOGIN: STEP 3 (Employee only) - verify location, finalize login
// FIX: close any stray still-open session before creating a new
// one, so a duplicate open session can never accumulate.
// ============================================================
router.post("/verify-location", async (req, res) => {
  try {
    const { emp_id, shop_id, location_code } = req.body;
        if (!req.auth || req.auth.emp_id !== emp_id) {
      return res.status(401).json({ error: "Please log in again" });
    }
    if (!emp_id || !shop_id || !location_code) {
      return res.status(400).json({ error: "Location required" });
    }

    const [locRows] = await pool.query(
      `SELECT * FROM locations WHERE location_code = ? AND shop_id = ?`,
      [location_code, shop_id]
    );
    if (locRows.length === 0) return res.status(400).json({ error: "Invalid location" });

        const [lock] = await pool.query(
      `UPDATE employees
              SET working_as = ?, is_logged_in = 1, status = 'LOGIN', last_ping_at = NOW()
       WHERE emp_id = ? AND (is_logged_in = 0 OR is_logged_in IS NULL)`,
      [location_code, emp_id]
    );
    if (lock.affectedRows === 0) {
      return res.status(403).json({ error: "This employee is already logged in elsewhere" });
    }
    // Close any stray still-open session before creating a fresh one
    await pool.query(
      `UPDATE sessions
       SET logout_time = NOW(),
           duration_seconds = TIMESTAMPDIFF(SECOND, login_time, NOW()),
           duration_display = SEC_TO_TIME(TIMESTAMPDIFF(SECOND, login_time, NOW()))
       WHERE emp_id = ? AND logout_time IS NULL`,
      [emp_id]
    );

    await pool.query(
      `INSERT INTO sessions (emp_id, emp_name, login_date, login_time, shop_id)
       SELECT emp_id, emp_name, DATE(NOW()), NOW(), shop_id FROM employees WHERE emp_id = ?`,
      [emp_id]
    );
    res.json({ success: true, message: "Login successful" });
  } catch (err) {
    console.error("verify-location error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// POST /api/stock/quick-login (Owner only, no password)
// body: shop_id, emp_id, location_code (optional, default ALL)
// Used when owner picks an employee for a quick sale.
// ============================================================
router.post("/quick-login", async (req, res) => {
  try {
    const { shop_id, emp_id, location_code } = req.body;
    if (!shop_id || !emp_id) return res.status(400).json({ error: "shop_id and emp_id required" });

    const [empRows] = await pool.query(
      `SELECT emp_id, emp_name, is_logged_in FROM employees
       WHERE emp_id = ? AND shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL)`,
      [emp_id, shop_id]
    );
    if (empRows.length === 0) return res.status(404).json({ error: "Employee not found" });

    const loc = (location_code || "ALL").trim().toUpperCase();

    const [lock] = await pool.query(
      `UPDATE employees
       SET working_as = ?, is_logged_in = 1, status = 'LOGIN', last_ping_at = NOW()
       WHERE emp_id = ? AND (is_logged_in = 0 OR is_logged_in IS NULL)`,
      [loc, emp_id]
    );
    if (lock.affectedRows === 0) {
      return res.status(403).json({ error: "This employee is already logged in elsewhere" });
    }

    await pool.query(
      `UPDATE sessions
       SET logout_time = NOW(),
           duration_seconds = TIMESTAMPDIFF(SECOND, login_time, NOW()),
           duration_display = SEC_TO_TIME(TIMESTAMPDIFF(SECOND, login_time, NOW()))
       WHERE emp_id = ? AND logout_time IS NULL`,
      [emp_id]
    );

    await pool.query(
      `INSERT INTO sessions (emp_id, emp_name, login_date, login_time, shop_id)
       SELECT emp_id, emp_name, DATE(NOW()), NOW(), shop_id FROM employees WHERE emp_id = ?`,
      [emp_id]
    );

    res.json({ success: true, message: "Quick login successful" });
  } catch (err) {
    console.error("quick-login error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// LOGOUT (Employee only)
// FIX: close ALL open sessions for this employee (not just the
// latest one), so a stray duplicate open session can never be
// left behind after logout.
// ============================================================
router.post("/logout", async (req, res) => {
  try {
    const { emp_id } = req.body;
    if (!emp_id) return res.status(400).json({ error: "emp_id required" });

    const [empRows] = await pool.query(
      `SELECT emp_name, shop_id FROM employees WHERE emp_id = ?`,
      [emp_id]
    );
    if (empRows.length === 0) return res.status(404).json({ error: "Employee not found" });

    // Close ALL open sessions for this emp (not just the latest one)
    await pool.query(
      `UPDATE sessions
       SET logout_time = NOW(),
           duration_seconds = TIMESTAMPDIFF(SECOND, login_time, NOW()),
           duration_display = SEC_TO_TIME(TIMESTAMPDIFF(SECOND, login_time, NOW()))
       WHERE emp_id = ? AND logout_time IS NULL`,
      [emp_id]
    );

    // Update employees table
    await pool.query(
      `UPDATE employees SET is_logged_in = 0, status = 'LOGOUT' WHERE emp_id = ?`,
      [emp_id]
    );
    res.json({ success: true, message: "Logout successful" });
  } catch (err) {
    console.error("logout error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// GET /api/stock/today-shift?emp_id=EMP001
// Total time worked TODAY across all sessions (any location)
// ============================================================
router.get("/today-shift", async (req, res) => {
  try {
    const { emp_id } = req.query;
    if (!emp_id) return res.status(400).json({ error: "emp_id required" });

    // 1. Open session (no logout yet) — no date filter
    const [openRows] = await pool.query(
      `SELECT login_time FROM sessions
       WHERE emp_id = ? AND logout_time IS NULL
       ORDER BY login_time DESC LIMIT 1`,
      [emp_id]
    );

    // 2. Today's already-closed sessions
    const [closedRows] = await pool.query(
      `SELECT login_time, logout_time, duration_seconds
       FROM sessions
              WHERE emp_id = ? AND logout_time IS NOT NULL
         AND DATE(logout_time) = DATE(NOW())
       ORDER BY login_time ASC`,
      [emp_id]
    );

        // 3. Today's midnight (IST) — returned as full DATETIME (not DATE) so the
    // driver's timezone:'+05:30' setting applies to it the same way it does
    // to login_time/logout_time. Plain DATE values skip that conversion,
    // which was the ~5.5hr skew causing wrong shift times on a fresh day.
        const [[{ today_midnight }]] = await pool.query(
      `SELECT CAST(DATE(NOW()) AS DATETIME) AS today_midnight`
    );
    let closedSeconds = 0;
    let firstLogin = null;

    closedRows.forEach(r => {
      const start = new Date(r.login_time) < new Date(today_midnight)
        ? new Date(today_midnight)
        : new Date(r.login_time);
      const end = new Date(r.logout_time);
      closedSeconds += Math.max(0, Math.floor((end - start) / 1000));
      if (!firstLogin || start < new Date(firstLogin)) firstLogin = start;
    });

    let openLoginTime = null;
    if (openRows.length > 0) {
      const rawLogin = new Date(openRows[0].login_time);
      openLoginTime = rawLogin < new Date(today_midnight) ? today_midnight : openRows[0].login_time;
      if (!firstLogin || new Date(openLoginTime) < new Date(firstLogin)) firstLogin = openLoginTime;
    }

    res.json({
      first_login: firstLogin,
      closed_seconds: closedSeconds,
      open_login_time: openLoginTime
    });
  } catch (err) {
    console.error("today-shift error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// GET /api/stock/added-today?shop_id=BSS001
// Count of stock batches added today (shop-wide)
// ============================================================
router.get("/added-today", async (req, res) => {
  try {
   if (!req.query.shop_id) return res.status(400).json({ error: "shop_id is required" });
const shopId = req.query.shop_id.trim().toUpperCase();
    const location = (req.query.location || "").trim().toUpperCase();

        const [rows] = await pool.query(
      `SELECT COUNT(*) AS cnt,
              COALESCE(SUM(CASE WHEN se.split_mode = 'Full Sharing' THEN se.quantity ELSE sp.assigned_qty END), 0) AS units
       FROM stock_entries se
       LEFT JOIN stock_location_split sp
         ON sp.barcode = se.barcode AND sp.batch_no = se.batch_no
        AND sp.shop_id = se.shop_id AND sp.location_code = ?
       WHERE se.shop_id = ? AND se.entry_date = CURDATE()
         AND (se.split_mode = 'Full Sharing' OR sp.assigned_qty > 0)`,
      [location, shopId]
    );

    res.json({ count: rows[0].cnt, units: rows[0].units });
  } catch (err) {
    console.error("added-today error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// GET /api/stock/new-stock?shop_id=BSS001&location=J1
// Location-filtered active stock list for employee view
// Status (Active/Sold/Expired) calculated live, no DB changes
//
// FIX (Full Sharing bug): "available" for a Full Sharing batch
// now comes from the single shared available_qty column instead
// of j1_available/j2_available, so both J1 and J2 employees see
// the same real remaining count for shared-pool products.
// Split/Manual batches are unchanged (still per-location).
// ============================================================
router.get("/new-stock", async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: "shop_id is required" });
const shopId = req.query.shop_id.trim().toUpperCase();
    const location = (req.query.location || "").trim().toUpperCase();

    const [rows] = await pool.query(
            `SELECT sls.barcode, sls.product_name, sls.kgs_ltr, sls.batch_info, sls.expire_date, sls.split_mode,
              sls.available_qty, sls.batch_status, sls.removed_qty, sls.Product_Image,
              sp.assigned_qty AS loc_assigned, sp.available_qty AS loc_available
       FROM stock_live_status sls
       LEFT JOIN stock_location_split sp
         ON sp.barcode = sls.barcode AND sp.batch_no = sls.batch_info
        AND sp.shop_id = sls.shop_id AND sp.location_code = ?
       WHERE sls.shop_id = ?
       ORDER BY sls.product_name ASC`,
      [location, shopId]
    );

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const result = rows.map(r => {
      const isFullSharing = r.split_mode === 'Full Sharing';
           const assigned = Number(r.loc_assigned) || 0;
      const available = isFullSharing
        ? Number(r.available_qty)
        : (Number(r.loc_available) || 0);
      const expireDate = new Date(r.expire_date);
      const isExpired = expireDate < today;

      let status = 'ACTIVE';
      if (r.batch_status === 'REMOVED') status = 'REMOVED';
      else if (isExpired) status = 'EXPIRED';
      else if (available <= 0) status = 'SOLD';

      return {
        barcode: r.barcode,
        product_name: r.product_name,
        batch_info: r.batch_info,
        split_mode: r.split_mode,
        assigned,
        available,
        expire_date: r.expire_date,
        status,
        image: r.Product_Image || null
      };
    });

    res.json({ data: result });
  } catch (err) {
    console.error("new-stock error:", err);
    res.status(500).json({ error: "Server error" });
  }
});
// ============================================================
// GET /api/stock/locations?shop_id=BSS001
// Returns this shop's locations (used by the login dropdown)
// ============================================================
router.get("/locations", async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: "shop_id is required" });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const [rows] = await pool.query(
      `SELECT location_code, location_name FROM locations WHERE shop_id = ? ORDER BY location_code`,
      [shopId]
    );
    res.json({ data: rows });
  } catch (err) {
    console.error("locations error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// MANAGE LOCATIONS (owner)
// ============================================================
router.get("/location-list", async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: "shop_id is required" });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const [rows] = await pool.query(
      `SELECT location_code, location_name, address FROM locations
       WHERE shop_id = ?
       ORDER BY CAST(SUBSTRING(location_code, 2) AS UNSIGNED), location_code`,
      [shopId]
    );
    const [shopRows] = await pool.query(
      `SELECT max_locations FROM shop_info WHERE shop_id = ?`, [shopId]
    );
    const max = shopRows.length ? Number(shopRows[0].max_locations) || 0 : 0;
    res.json({ data: rows, max_locations: max });
  } catch (err) {
    console.error("location-list error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/location-add", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    if (!req.body.shop_id) { conn.release(); return res.status(400).json({ error: "shop_id is required" }); }
    const shopId = req.body.shop_id.trim().toUpperCase();
    const name = String(req.body.location_name || "").trim();
    const address = String(req.body.address || "").trim();
    if (!name) { conn.release(); return res.status(400).json({ error: "Location name is required" }); }
    if (name.length > 100 || address.length > 255) {
      conn.release();
      return res.status(400).json({ error: "Name or address is too long" });
    }

    await conn.beginTransaction();
    const [shopRows] = await conn.query(
      `SELECT max_locations FROM shop_info WHERE shop_id = ? FOR UPDATE`, [shopId]
    );
    if (!shopRows.length) {
      await conn.rollback(); conn.release();
      return res.status(404).json({ error: "Shop not found" });
    }
    const max = Number(shopRows[0].max_locations) || 0;
    const [existing] = await conn.query(
      `SELECT location_code FROM locations WHERE shop_id = ?`, [shopId]
    );
    if (existing.length >= max) {
      await conn.rollback(); conn.release();
      return res.status(400).json({ error: `Location limit reached (${max}). Contact support to increase it.` });
    }

    // Next code = highest J-number ever used by this shop (locations + past sales) + 1,
    // so a deleted location's code is never reused.
    const [usedRows] = await conn.query(
      `SELECT DISTINCT split_side AS code FROM sales WHERE shop_id = ? AND split_side IS NOT NULL`, [shopId]
    );
    let maxNum = 0;
    existing.map(r => r.location_code).concat(usedRows.map(r => r.code)).forEach(c => {
      const m = /^J(\d+)$/i.exec(String(c || "").trim());
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    });
    const code = "J" + (maxNum + 1);

    await conn.query(
      `INSERT INTO locations (location_code, shop_id, location_name, address) VALUES (?, ?, ?, ?)`,
      [code, shopId, name, address || null]
    );
    await conn.commit();
    conn.release();
    res.json({ success: true, location_code: code });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error("location-add error:", err);
    res.status(500).json({ error: "Could not add location" });
  }
});

router.post("/location-edit", async (req, res) => {
  try {
    if (!req.body.shop_id || !req.body.location_code) {
      return res.status(400).json({ error: "shop_id and location_code are required" });
    }
    const shopId = req.body.shop_id.trim().toUpperCase();
    const code = String(req.body.location_code).trim().toUpperCase();
    const name = String(req.body.location_name || "").trim();
    const address = String(req.body.address || "").trim();
    if (!name) return res.status(400).json({ error: "Location name is required" });
    if (name.length > 100 || address.length > 255) {
      return res.status(400).json({ error: "Name or address is too long" });
    }
    const [result] = await pool.query(
      `UPDATE locations SET location_name = ?, address = ? WHERE shop_id = ? AND location_code = ?`,
      [name, address || null, shopId, code]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: "Location not found" });
    res.json({ success: true });
  } catch (err) {
    console.error("location-edit error:", err);
    res.status(500).json({ error: "Could not update location" });
  }
});

router.post("/location-delete", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    if (!req.body.shop_id || !req.body.location_code) {
      conn.release();
      return res.status(400).json({ error: "shop_id and location_code are required" });
    }
    const shopId = req.body.shop_id.trim().toUpperCase();
    const code = String(req.body.location_code).trim().toUpperCase();

    const [locs] = await conn.query(`SELECT location_code FROM locations WHERE shop_id = ?`, [shopId]);
    if (!locs.some(l => String(l.location_code).toUpperCase() === code)) {
      conn.release();
      return res.status(404).json({ error: "Location not found" });
    }
    if (locs.length <= 1) {
      conn.release();
      return res.status(400).json({ error: "A shop must keep at least one location" });
    }

    const [emp] = await conn.query(
      `SELECT emp_id FROM employees
       WHERE shop_id = ? AND working_as = ? AND is_logged_in = 1 AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1`,
      [shopId, code]
    );
    if (emp.length) {
      conn.release();
      return res.status(400).json({ error: `An employee is logged in at ${code} right now` });
    }

    // Stock still sitting at this location (shared "Full Sharing" batches are ignored)
    const [stock] = await conn.query(
      `SELECT 1 FROM stock_location_split sp
       JOIN stock_live_status sls
         ON sls.barcode = sp.barcode AND sls.batch_info = sp.batch_no AND sls.shop_id = sp.shop_id
       WHERE sp.shop_id = ? AND sp.location_code = ? AND sp.available_qty > 0
         AND sls.split_mode <> 'Full Sharing' AND sls.batch_status = 'ACTIVE' LIMIT 1`,
      [shopId, code]
    );
    if (stock.length) {
      conn.release();
      return res.status(400).json({ error: `${code} still has stock. Move or remove it first.` });
    }

    await conn.beginTransaction();
    await conn.query(`DELETE FROM locations WHERE shop_id = ? AND location_code = ?`, [shopId, code]);
    await conn.query(`DELETE FROM stock_location_split WHERE shop_id = ? AND location_code = ?`, [shopId, code]);
    await conn.commit();
    conn.release();
    res.json({ success: true });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error("location-delete error:", err);
    res.status(500).json({ error: "Could not delete location" });
  }
});

// ===== STAFF (owner page) =====

// GET /api/stock/staff-list?shop_id=BSS001
router.get("/staff-list", async (req, res) => {
  try {
    const shopId = (req.query.shop_id || "").trim().toUpperCase();
    if (!shopId) return res.status(400).json({ success: false, message: "shop_id required" });

    const [shopRows] = await pool.query(
      `SELECT max_employees FROM shop_info WHERE shop_id = ?`, [shopId]
    );
    const maxEmployees = shopRows.length ? Number(shopRows[0].max_employees) || 0 : 0;

    const [emps] = await pool.query(
      `SELECT emp_id, emp_name, contact_no, gmail, role, working_as, is_logged_in
       FROM employees
       WHERE shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL)
         AND (role IS NULL OR role <> 'Owner')
       ORDER BY emp_id`, [shopId]);

    const [ses] = await pool.query(
      `SELECT emp_id, login_time, logout_time, duration_seconds
       FROM sessions WHERE shop_id = ? AND login_date = CURDATE()
       ORDER BY login_time`, [shopId]);

    const [last] = await pool.query(
      `SELECT emp_id, MAX(logout_time) AS last_logout
       FROM sessions WHERE shop_id = ? AND logout_time IS NOT NULL
       GROUP BY emp_id`, [shopId]);

    const [sal] = await pool.query(
      `SELECT sold_by AS emp_id, COUNT(DISTINCT invoice_no) AS bills,
              COALESCE(SUM(total_amount),0) AS amount
       FROM sales WHERE shop_id = ? AND DATE(sale_date) = CURDATE()
       GROUP BY sold_by`, [shopId]);

    const now = Date.now();
    const staff = emps.map(e => {
      let worked = 0, open = null;
      ses.filter(s => s.emp_id === e.emp_id).forEach(s => {
        if (s.logout_time) worked += Number(s.duration_seconds) || 0;
        else {
          open = s;
          worked += Math.max(0, Math.floor((now - new Date(s.login_time).getTime()) / 1000));
        }
      });
      const sl = sal.find(x => x.emp_id === e.emp_id);
      const ls = last.find(x => x.emp_id === e.emp_id);
      const loggedIn = Number(e.is_logged_in) === 1;
      return {
        emp_id: e.emp_id, name: e.emp_name, role: e.role,
        phone: e.contact_no, email: e.gmail,
        logged_in: loggedIn,
        location: loggedIn ? (e.working_as || "") : "",
        logged_in_since: open ? open.login_time : null,
        last_seen: ls ? ls.last_logout : null,
        worked_seconds_today: worked,
        sales_amount_today: sl ? Number(sl.amount) : 0,
        bills_today: sl ? Number(sl.bills) : 0
      };
    });

        const li = staff.filter(s => s.logged_in).length;
    res.json({ success: true, staff, max_employees: maxEmployees, counts: { total: staff.length, logged_in: li, logged_out: staff.length - li } });
  } catch (err) {
    console.error("staff-list error:", err);
    res.status(500).json({ success: false, message: "Could not load staff" });
  }
});

// GET /api/stock/staff-attendance?shop_id=BSS001&emp_id=EMP002&from=2026-09-13&to=2026-09-19
// ============================================================
// STAFF ROUTES (owner page)
// HOW TO USE: in routes/stock.js, delete your old
// "staff-attendance" route and paste everything below in its place.
// Keep `module.exports = router;` as the very last line.
// (staff-list stays as it is.)
// ============================================================

// ---------- helpers ----------
const PHONE_RE = /^[0-9]{10}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readStaffBody(body) {
  return {
    shopId: String(body.shop_id || "").trim().toUpperCase(),
    empId: String(body.emp_id || "").trim(),
    name: String(body.emp_name || "").trim(),
    phone: String(body.contact_no || "").trim(),
    email: String(body.gmail || "").trim(),
    role: String(body.role || "").trim(),
    password: String(body.password || "")
  };
}

function validateStaff(b, requirePassword) {
  const errors = {};
  if (!b.name) errors.emp_name = "Name is required";
  if (!b.phone) errors.contact_no = "Phone is required";
  else if (!PHONE_RE.test(b.phone)) errors.contact_no = "Phone must be 10 digits";
  if (b.email && !EMAIL_RE.test(b.email)) errors.gmail = "Enter a valid email";
  if (!b.role) errors.role = "Role is required";
  else if (b.role.toLowerCase() === "owner") errors.role = "Owner role cannot be used here";
  if (requirePassword && !b.password.trim()) errors.password = "Password is required";
  return errors;
}

function sendValidationError(res, errors) {
  const first = Object.values(errors)[0];
  return res.status(400).json({ success: false, message: first, errors });
}

// Closes open sessions. Uses the last heartbeat time when available, so a
// stuck session does not count hours nobody worked. Otherwise uses NOW().
async function closeOpenSessions(conn, empId) {
  const closeAt =
    "IF(e.last_ping_at IS NOT NULL AND e.last_ping_at >= s.login_time AND e.last_ping_at <= NOW(), e.last_ping_at, NOW())";
  await conn.query(
    `UPDATE sessions s
     JOIN employees e ON e.emp_id = s.emp_id
     SET s.logout_time = ${closeAt},
         s.duration_seconds = TIMESTAMPDIFF(SECOND, s.login_time, ${closeAt}),
         s.duration_display = SEC_TO_TIME(TIMESTAMPDIFF(SECOND, s.login_time, ${closeAt}))
     WHERE s.emp_id = ? AND s.logout_time IS NULL`,
    [empId]
  );
}

// ============================================================
// GET /api/stock/staff-attendance?shop_id=BSS001&emp_id=EMP002&from=2026-09-13&to=2026-09-19
// (login_date is now returned as plain text so the day never shifts)
// ============================================================
router.get("/staff-attendance", async (req, res) => {
  try {
    const shopId = (req.query.shop_id || "").trim().toUpperCase();
    const { emp_id, from, to } = req.query;
    if (!shopId || !emp_id || !from || !to)
      return res.status(400).json({ success: false, message: "shop_id, emp_id, from, to required" });

    const [logins] = await pool.query(
      `SELECT session_id, DATE_FORMAT(login_date, '%Y-%m-%d') AS login_date,
              login_time, logout_time, duration_seconds
       FROM sessions
       WHERE shop_id = ? AND emp_id = ? AND login_date BETWEEN ? AND ?
       ORDER BY login_time DESC`, [shopId, emp_id, from, to]);

    const [daily] = await pool.query(
      "SELECT `Date` AS log_date, `LOGIN` AS first_login, `LOGOUT` AS last_logout, `Duration` AS duration " +
      "FROM emp_login_logout_all WHERE `Shop ID` = ? AND `EMP ID` = ? " +
      "AND STR_TO_DATE(`Date`, '%d-%m-%Y') BETWEEN ? AND ? " +
      "ORDER BY STR_TO_DATE(`Date`, '%d-%m-%Y') DESC", [shopId, emp_id, from, to]);

    res.json({ success: true, logins, daily });
  } catch (err) {
    console.error("staff-attendance error:", err);
    res.status(500).json({ success: false, message: "Could not load attendance" });
  }
});

// ============================================================
// GET /api/stock/staff-check-phone?contact_no=9876543210&except_emp_id=EMP002
// Live duplicate check. Looks at ALL shops and deactivated staff too.
// ============================================================
router.get("/staff-check-phone", async (req, res) => {
  try {
    const phone = String(req.query.contact_no || "").trim();
    const exceptEmp = String(req.query.except_emp_id || "").trim();
    const shopId = String(req.query.shop_id || "").trim().toUpperCase();
    if (!PHONE_RE.test(phone)) return res.json({ success: true, valid: false, exists: false });
    if (!shopId) return res.status(400).json({ success: false, message: "shop_id required" });

    const [rows] = await pool.query(
     `SELECT emp_id FROM employees WHERE contact_no = ? AND emp_id <> ? AND shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1`,
      [phone, exceptEmp, shopId]
    );
    res.json({ success: true, valid: true, exists: rows.length > 0 });
  } catch (err) {
    console.error("staff-check-phone error:", err);
    res.status(500).json({ success: false, message: "Could not check phone" });
  }
});

// ============================================================
// POST /api/stock/staff-add
// body: shop_id, emp_name, contact_no, gmail (optional), role, password
// EMP ID is generated automatically (next number after the highest).
// ============================================================
router.post("/staff-add", async (req, res) => {
  try {
    const b = readStaffBody(req.body);
    if (!b.shopId) return res.status(400).json({ success: false, message: "shop_id required" });

        const errors = validateStaff(b, true);
    if (Object.keys(errors).length) return sendValidationError(res, errors);

    const [shopRows] = await pool.query(`SELECT max_employees FROM shop_info WHERE shop_id = ?`, [b.shopId]);
    const maxEmployees = shopRows.length ? Number(shopRows[0].max_employees) || 0 : 0;
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS c FROM employees WHERE shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL) AND (role IS NULL OR role <> 'Owner')`,
      [b.shopId]
    );
    if (countRows[0].c >= maxEmployees) {
      return res.status(400).json({ success: false, message: `Employee limit reached (${maxEmployees}). Contact support to increase it.` });
    }

    const [dup] = await pool.query(`SELECT emp_id, is_deleted FROM employees WHERE contact_no = ? AND shop_id = ? LIMIT 1`, [b.phone, b.shopId]);if (dup.length && Number(dup[0].is_deleted) === 0) {
  return res.status(409).json({
    success: false,
    message: "This mobile number is already registered",
    errors: { contact_no: "This mobile number is already registered" }
  });
}

if (dup.length && Number(dup[0].is_deleted) === 1) {
  // Reactivate the old deleted employee instead of creating a new one
  await pool.query(
    `UPDATE employees
     SET emp_name = ?, gmail = ?, role = ?, password = ?, is_deleted = 0,
         status = 'LOGOUT', is_logged_in = 0, shop_id = ?, updated_at = NOW()
     WHERE emp_id = ?`,
    [b.name, b.email || null, b.role, b.password, b.shopId, dup[0].emp_id]
  );
  return res.json({ success: true, emp_id: dup[0].emp_id, reactivated: true });
}

    for (let attempt = 0; attempt < 3; attempt++) {
      const [[m]] = await pool.query(
        `SELECT COALESCE(MAX(CAST(SUBSTRING(emp_id, 4) AS UNSIGNED)), 0) AS mx
         FROM employees WHERE emp_id REGEXP '^EMP[0-9]+$'`
      );
      const empId = "EMP" + String(Number(m.mx) + 1).padStart(3, "0");
      try {
        await pool.query(
          `INSERT INTO employees
             (emp_id, emp_name, contact_no, gmail, role, password, status, is_deleted, is_logged_in,
              shop_id, skip_me, emergency_status, is_current_turn, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'LOGOUT', 0, 0, ?, 0, 'none', 0, NOW(), NOW())`,
          [empId, b.name, b.phone, b.email || null, b.role, b.password, b.shopId]
        );
        return res.json({ success: true, emp_id: empId });
      } catch (e) {
        if (e.code !== "ER_DUP_ENTRY") throw e; // else try the next number
      }
    }
    res.status(409).json({ success: false, message: "Could not create employee, please try again" });
  } catch (err) {
    console.error("staff-add error:", err);
    res.status(500).json({ success: false, message: "Could not add employee" });
  }
});

// ============================================================
// POST /api/stock/staff-edit
// body: shop_id, emp_id, emp_name, contact_no, gmail (optional), role,
//       password (optional: leave empty to keep the old one)
// ============================================================
router.post("/staff-edit", async (req, res) => {
  try {
    const b = readStaffBody(req.body);
    if (!b.shopId || !b.empId)
      return res.status(400).json({ success: false, message: "shop_id and emp_id required" });

    const errors = validateStaff(b, false);
    if (Object.keys(errors).length) return sendValidationError(res, errors);

    const [emp] = await pool.query(
      `SELECT emp_id, role FROM employees
       WHERE emp_id = ? AND shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL)`,
      [b.empId, b.shopId]
    );
    if (!emp.length) return res.status(404).json({ success: false, message: "Employee not found" });
    if (String(emp[0].role || "").toLowerCase() === "owner")
      return res.status(403).json({ success: false, message: "Owner cannot be edited here" });

   const [dup] = await pool.query(
      `SELECT emp_id FROM employees WHERE contact_no = ? AND emp_id <> ? AND shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL) LIMIT 1`,
      [b.phone, b.empId, b.shopId]
    );
    if (dup.length) {
      return res.status(409).json({
        success: false,
        message: "This mobile number is already registered",
        errors: { contact_no: "This mobile number is already registered" }
      });
    }

    let sql = `UPDATE employees SET emp_name = ?, contact_no = ?, gmail = ?, role = ?, updated_at = NOW()`;
    const params = [b.name, b.phone, b.email || null, b.role];
    if (b.password.trim()) { sql += `, password = ?`; params.push(b.password); }
    sql += ` WHERE emp_id = ? AND shop_id = ?`;
    params.push(b.empId, b.shopId);

    await pool.query(sql, params);
    res.json({ success: true });
  } catch (err) {
    console.error("staff-edit error:", err);
    res.status(500).json({ success: false, message: "Could not update employee" });
  }
});

// ============================================================
// POST /api/stock/staff-deactivate
// body: shop_id, emp_id
// Hides the employee (is_deleted = 1). Old sales and attendance stay saved.
// ============================================================
router.post("/staff-deactivate", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const b = readStaffBody(req.body);
    if (!b.shopId || !b.empId) {
      return res.status(400).json({ success: false, message: "shop_id and emp_id required" });
    }

    const [emp] = await conn.query(
      `SELECT emp_id, role FROM employees
       WHERE emp_id = ? AND shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL)`,
      [b.empId, b.shopId]
    );
    if (!emp.length) return res.status(404).json({ success: false, message: "Employee not found" });
    if (String(emp[0].role || "").toLowerCase() === "owner")
      return res.status(403).json({ success: false, message: "Owner cannot be deactivated" });

    await conn.beginTransaction();
    await closeOpenSessions(conn, b.empId);
    await conn.query(
      `UPDATE employees
       SET is_deleted = 1, is_logged_in = 0, status = 'LOGOUT', updated_at = NOW()
       WHERE emp_id = ? AND shop_id = ?`,
      [b.empId, b.shopId]
    );
    await conn.commit();
    res.json({ success: true });
  } catch (err) {
    await conn.rollback();
    console.error("staff-deactivate error:", err);
    res.status(500).json({ success: false, message: "Could not deactivate employee" });
  } finally {
    conn.release();
  }
});

// ============================================================
// POST /api/stock/staff-unlock
// body: shop_id, emp_id
// Frees a stuck "logged in" employee so they can log in again.
// ============================================================
router.post("/staff-unlock", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const b = readStaffBody(req.body);
    if (!b.shopId || !b.empId) {
      return res.status(400).json({ success: false, message: "shop_id and emp_id required" });
    }

    const [emp] = await conn.query(
      `SELECT emp_id, is_logged_in FROM employees
       WHERE emp_id = ? AND shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL)`,
      [b.empId, b.shopId]
    );
    if (!emp.length) return res.status(404).json({ success: false, message: "Employee not found" });
    if (Number(emp[0].is_logged_in) !== 1)
      return res.status(400).json({ success: false, message: "Employee is not logged in" });

    await conn.beginTransaction();
    await closeOpenSessions(conn, b.empId);
    await conn.query(
      `UPDATE employees SET is_logged_in = 0, status = 'LOGOUT', updated_at = NOW()
       WHERE emp_id = ? AND shop_id = ?`,
      [b.empId, b.shopId]
    );
    await conn.commit();
    res.json({ success: true });
  } catch (err) {
    await conn.rollback();
    console.error("staff-unlock error:", err);
    res.status(500).json({ success: false, message: "Could not unlock login" });
  } finally {
    conn.release();
  }
});
module.exports = router;
