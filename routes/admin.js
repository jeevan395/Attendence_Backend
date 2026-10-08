const express = require("express");
const router = express.Router();
const pool = require("../db/pool");
const { setAdminCookie, requireAdmin } = require("../auth");

// ============================================================
// ADMIN LOGIN: STEP 1 - check mobile -> return name (role must be Admin)
// ============================================================
router.post("/check-mobile", async (req, res) => {
  try {
    const { contact_no } = req.body;
    if (!contact_no) return res.status(400).json({ error: "Mobile number required" });

    const [rows] = await pool.query(
      `SELECT emp_id, emp_name FROM employees WHERE contact_no = ? AND role = 'Admin' AND is_deleted = 0`,
      [contact_no]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Mobile number not found" });

    res.json({ emp_name: rows[0].emp_name });
  } catch (err) {
    console.error("admin check-mobile error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// ADMIN LOGIN: STEP 2 - check emp_id + password
// ============================================================
router.post("/verify-password", async (req, res) => {
  try {
    const { contact_no, emp_id, password } = req.body;
    if (!contact_no || !emp_id || !password) {
      return res.status(400).json({ error: "Missing fields" });
    }

    const [rows] = await pool.query(
      `SELECT emp_id, emp_name FROM employees
       WHERE contact_no = ? AND emp_id = ? AND password = ? AND role = 'Admin' AND is_deleted = 0`,
      [contact_no, emp_id, password]
    );
    if (rows.length === 0) return res.status(401).json({ error: "Invalid EMP ID or password" });

    // Admin is verified -> give the admin cookie
    setAdminCookie(res, { emp_id: rows[0].emp_id });

    res.json({ success: true, emp_id: rows[0].emp_id, emp_name: rows[0].emp_name });
  } catch (err) {
    console.error("admin verify-password error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ============================================================
// EVERYTHING BELOW THIS LINE NEEDS ADMIN LOGIN
// ============================================================
router.use(requireAdmin);

// ============================================================
// GET /api/admin/businesses -> all shops (shop_info)
// ============================================================
router.get("/businesses", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT shop_id, shop_name, owner_name, contact_number, whatsapp_number, address, latitude, longitude,
              status, marketplace_status, max_locations, max_employees, invoice_queue_enabled
       FROM shop_info ORDER BY shop_id`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("admin businesses error:", err);
    res.status(500).json({ success: false, message: "Could not load businesses" });
  }
});

// ============================================================
// POST /api/admin/business-add
// Returns field-specific errors so the UI can highlight the exact box:
// { success:false, field:"contact_number", message:"..." }
// ============================================================
router.post("/business-add", async (req, res) => {
  try {
   const {
  shop_id, shop_name, owner_name, contact_number, whatsapp_number, address,
  latitude, longitude, max_locations, max_employees,
  owner_emp_id, owner_password
} = req.body;

    if (!shop_id) {
      return res.status(400).json({ success: false, field: "shop_id", message: "shop_id is required" });
    }
    if (!shop_name) {
      return res.status(400).json({ success: false, field: "shop_name", message: "shop_name is required" });
    }
    if (!owner_name) {
      return res.status(400).json({ success: false, field: "owner_name", message: "owner_name is required" });
    }
    if (!address) {
      return res.status(400).json({ success: false, field: "address", message: "address is required" });
    }
    const contactStr = String(contact_number || "");
    if (!/^[0-9]{10}$/.test(contactStr)) {
      const reason = contactStr.length === 0
        ? "contact_number is required"
        : contactStr.length < 10
          ? "contact_number has fewer than 10 digits"
          : contactStr.length > 10
            ? "contact_number has more than 10 digits"
            : "contact_number must contain only digits";
      return res.status(400).json({ success: false, field: "contact_number", message: reason });
    }
    if (latitude === undefined || latitude === "" || isNaN(Number(latitude))) {
      return res.status(400).json({ success: false, field: "latitude", message: "latitude must be a valid number" });
    }
    if (longitude === undefined || longitude === "" || isNaN(Number(longitude))) {
      return res.status(400).json({ success: false, field: "longitude", message: "longitude must be a valid number" });
    }
    const maxLoc = Number(max_locations), maxEmp = Number(max_employees);
    if (!Number.isInteger(maxLoc) || maxLoc < 1) {
      return res.status(400).json({ success: false, field: "max_locations", message: "max_locations must be a whole number, minimum 1" });
    }
    if (!Number.isInteger(maxEmp) || maxEmp < 1) {
      return res.status(400).json({ success: false, field: "max_employees", message: "max_employees must be a whole number, minimum 1" });
    }
    // Owner account validation
    const ownerEmpId = String(owner_emp_id || "").trim().toUpperCase();
    const ownerPassword = String(owner_password || "").trim();
    if (!ownerEmpId) {
      return res.status(400).json({ success: false, field: "owner_emp_id", message: "Owner EMP ID is required" });
    }
    if (!ownerEmpId.startsWith("OWR")) {
      return res.status(400).json({ success: false, field: "owner_emp_id", message: "Owner EMP ID must start with OWR" });
    }
    if (!ownerPassword) {
      return res.status(400).json({ success: false, field: "owner_password", message: "Owner password is required" });
    }

    const id = String(shop_id).trim().toUpperCase();

    const [dupShop] = await pool.query(`SELECT shop_id FROM shop_info WHERE shop_id = ?`, [id]);
    if (dupShop.length) {
      return res.status(409).json({ success: false, field: "shop_id", message: "This shop_id already exists" });
    }

    // emp_id and password must be unique across ALL shops, not just this one
    const [dupEmpId] = await pool.query(`SELECT emp_id FROM employees WHERE emp_id = ?`, [ownerEmpId]);
    if (dupEmpId.length) {
      return res.status(409).json({ success: false, field: "owner_emp_id", message: "This Owner EMP ID is already used somewhere else" });
    }
    const [dupPassword] = await pool.query(`SELECT emp_id FROM employees WHERE password = ?`, [ownerPassword]);
    if (dupPassword.length) {
      return res.status(409).json({ success: false, field: "owner_password", message: "This password is already used by another account — choose a different one" });
    }

    // Note: contact_number duplicates are allowed on purpose — the same owner
    // may register more than one business with the same phone number.

    await pool.query(
  `INSERT INTO shop_info
    (shop_id, shop_name, owner_name, contact_number, whatsapp_number, address, latitude, longitude,
     status, marketplace_status, max_locations, max_employees)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 'active', ?, ?)`,
  [id, shop_name, owner_name, contactStr, whatsapp_number || null, address, latitude, longitude, maxLoc, maxEmp]
);

    // Create the owner's login in the employees table
    await pool.query(
      `INSERT INTO employees
        (emp_id, emp_name, contact_no, role, password, status, is_deleted, shop_id)
       VALUES (?, ?, ?, 'Owner', ?, 'LOGOUT', 0, ?)`,
      [ownerEmpId, owner_name, contactStr, ownerPassword, id]
    );

    res.json({ success: true, shop_id: id, owner_emp_id: ownerEmpId });
  } catch (err) {
    console.error("business-add error:", err);
    // Surface duplicate-key errors from MySQL as a field-specific message when possible
    if (err && err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ success: false, field: "contact_number", message: "This value already exists (duplicate entry)" });
    }
    res.status(500).json({ success: false, message: "Could not add business (server error)" });
  }
});

// ============================================================
// POST /api/admin/business-toggle
// body: shop_id, field ('status' | 'marketplace_status'), value ('active' | 'inactive')
// ============================================================
router.post("/business-toggle", async (req, res) => {
  try {
    const { shop_id, field, value } = req.body;
    if (!shop_id || !["status", "marketplace_status"].includes(field) || !["active", "inactive"].includes(value)) {
      return res.status(400).json({ success: false, message: "Invalid request" });
    }
    const id = String(shop_id).trim().toUpperCase();
    await pool.query(`UPDATE shop_info SET ${field} = ? WHERE shop_id = ?`, [value, id]);
    res.json({ success: true });
  } catch (err) {
    console.error("business-toggle error:", err);
    res.status(500).json({ success: false, message: "Could not update status" });
  }
});

// ============================================================
// POST /api/admin/business-set-limit
// body: shop_id, field ('max_locations' | 'max_employees'), value (number)
// Blocks reducing below current usage (server-side safety net).
// ============================================================
router.post("/business-set-limit", async (req, res) => {
  try {
    const { shop_id, field, value } = req.body;
    if (!shop_id || !["max_locations", "max_employees"].includes(field)) {
      return res.status(400).json({ success: false, message: "Invalid request" });
    }
    const id = String(shop_id).trim().toUpperCase();
    const n = Number(value);
    if (isNaN(n) || n < 0) return res.status(400).json({ success: false, message: "Invalid number" });

    let currentCount = 0;
    if (field === "max_locations") {
      const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM locations WHERE shop_id = ?`, [id]);
      currentCount = rows[0].c;
    } else {
      const [rows] = await pool.query(
        `SELECT COUNT(*) AS c FROM employees WHERE shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL) AND (role IS NULL OR role <> 'Owner')`,
        [id]
      );
      currentCount = rows[0].c;
    }
    if (n < currentCount) {
      return res.status(400).json({
        success: false,
        message: `Cannot set below ${currentCount} — that many are already in use.`
      });
    }

    await pool.query(`UPDATE shop_info SET ${field} = ? WHERE shop_id = ?`, [n, id]);
    res.json({ success: true });
  } catch (err) {
    console.error("business-set-limit error:", err);
    res.status(500).json({ success: false, message: "Could not update limit" });
  }
});

// ============================================================
// GET /api/admin/business-locations?shop_id=BSS001 -> view only
// ============================================================
router.get("/business-locations", async (req, res) => {
  try {
    const id = String(req.query.shop_id || "").trim().toUpperCase();
    if (!id) return res.status(400).json({ success: false, message: "shop_id required" });
    const [rows] = await pool.query(
      `SELECT location_code, location_name, address FROM locations WHERE shop_id = ? ORDER BY location_code`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("business-locations error:", err);
    res.status(500).json({ success: false, message: "Could not load locations" });
  }
});

// ============================================================
// GET /api/admin/business-employees?shop_id=BSS001 -> view only
// Only 4 columns: name, role, phone, status
// ============================================================
router.get("/business-employees", async (req, res) => {
  try {
    const id = String(req.query.shop_id || "").trim().toUpperCase();
    if (!id) return res.status(400).json({ success: false, message: "shop_id required" });
    const [rows] = await pool.query(
      `SELECT emp_name, role, contact_no, status FROM employees
       WHERE shop_id = ? AND (is_deleted = 0 OR is_deleted IS NULL) AND (role IS NULL OR role <> 'Owner')
       ORDER BY emp_name`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("business-employees error:", err);
    res.status(500).json({ success: false, message: "Could not load employees" });
  }
});

// ============================================================
// POST /api/admin/business-delete
// ============================================================
router.post("/business-delete", async (req, res) => {
  try {
    const id = String(req.body.shop_id || "").trim().toUpperCase();
    if (!id) return res.status(400).json({ success: false, message: "shop_id required" });

    const [rows] = await pool.query(`SELECT shop_id FROM shop_info WHERE shop_id = ?`, [id]);
    if (!rows.length) return res.status(404).json({ success: false, message: "Business not found" });

    await pool.query(`DELETE FROM shop_info WHERE shop_id = ?`, [id]);
    res.json({ success: true });
  } catch (err) {
    console.error("business-delete error:", err);
    res.status(500).json({ success: false, message: "Could not delete business" });
  }
});

router.post("/business-update", async (req, res) => {
  try {
    const { shop_id, shop_name, owner_name, contact_number, whatsapp_number, address, latitude, longitude } = req.body;
    const id = String(shop_id || "").trim().toUpperCase();
    if (!id) return res.status(400).json({ success: false, message: "shop_id required" });

    await pool.query(
      `UPDATE shop_info SET shop_name=?, owner_name=?, contact_number=?, whatsapp_number=?, address=?, latitude=?, longitude=?
       WHERE shop_id=?`,
      [shop_name, owner_name, contact_number, whatsapp_number || null, address, latitude, longitude, id]
    );
    res.json({ success: true });
  } catch (err) {
    console.error("business-update error:", err);
    res.status(500).json({ success: false, message: "Could not update business" });
  }
});

module.exports = router;
