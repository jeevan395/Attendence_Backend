const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const { sendInvoiceEmail } = require('./utils/mailer');

router.get('/products', async (req, res) => {
  try {
    const shopId = (req.query.shop_id || 'BSS001').trim().toUpperCase();
    const [rows] = await pool.query(
      'SELECT DISTINCT product_name FROM sales WHERE shop_id = ? ORDER BY product_name',
      [shopId]
    );
    res.json({ data: rows.map(r => r.product_name) });
  } catch (err) {
    console.error('Error in /api/sales/products:', err);
    res.status(500).json({ error: 'Failed to fetch product list' });
  }
});

router.get('/', async (req, res) => {
  try {
    const { emp_id, product, from, to, location } = req.query;
    const shopId = (req.query.shop_id || 'BSS001').trim().toUpperCase();
    let query = `
      SELECT s.product_name, s.quantity, s.total_amount, s.payment_mode, s.batch_no,
             s.sold_by, s.created_at, s.split_side, sls.Product_Image
      FROM sales s
      LEFT JOIN stock_live_status sls ON s.batch_no = sls.batch_info AND s.shop_id = sls.shop_id
      WHERE s.shop_id = ?
    `;
    const params = [shopId];
    if (emp_id) {
      const ids = emp_id.split(',').map(s => s.trim()).filter(Boolean);
      query += ` AND s.sold_by IN (${ids.map(()=>'?').join(',')})`;
      params.push(...ids);
    }
    if (product) {
      query += ' AND s.product_name LIKE ?';
      params.push(`%${product}%`);
    }
    if (location) {
      query += ' AND s.split_side = ?';
      params.push(location);
    }
    if (from) {
      query += " AND CONVERT_TZ(s.created_at, '+00:00', '+05:30') >= ?";
      params.push(`${from} 00:00:00`);
    }
    if (to) {
      query += " AND CONVERT_TZ(s.created_at, '+00:00', '+05:30') <= ?";
      params.push(`${to} 23:59:59`);
    }
    query += ' ORDER BY s.created_at DESC';
    const [rows] = await pool.query(query, params);
    const formatted = rows.map(r => ({
      product: r.product_name,
      quantity: Number(r.quantity),
      totalAmount: Number(r.total_amount),
      paymentMode: r.payment_mode,
      batchNo: r.batch_no,
      source: r.sold_by,
      location: r.split_side,
      dateTime: r.created_at,
      image: r.Product_Image || null
    }));
    res.json({ data: formatted });
  } catch (err) {
    console.error('Error in /api/sales:', err);
    res.status(500).json({ error: 'Failed to fetch sales data' });
  }
});
// ============================================================
// GET /api/sales/product/:barcode?shop_id=BSS001&location=J1
// Lookup a product for billing by barcode. Returns all ACTIVE
// batches for this barcode with stock available at the employee's
// location, sorted oldest-expiry-first (FIFO), so the Sales page
// can show price + total available and checkout can deduct FIFO.
// ============================================================
router.get('/product/:barcode', async (req, res) => {
  try {
    const { barcode } = req.params;
    const shopId = (req.query.shop_id || 'BSS001').trim().toUpperCase();
    const location = (req.query.location || '').trim().toUpperCase();

    if (!['J1', 'J2'].includes(location)) {
      return res.status(400).json({ error: 'Valid location (J1 or J2) is required' });
    }

    const availCol = location === 'J2' ? 'j2_available' : 'j1_available';

    const [rows] = await pool.query(
      `SELECT barcode, batch_info, product_name, kgs_ltr, selling_price, purchasing_price,
              expire_date, ${availCol} AS available
       FROM stock_live_status
       WHERE barcode = ? AND shop_id = ? AND batch_status = 'ACTIVE' AND ${availCol} > 0
       ORDER BY expire_date ASC`,
      [barcode, shopId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Product not found or out of stock at this location' });
    }

    const totalAvailable = rows.reduce((sum, r) => sum + Number(r.available), 0);

    res.json({
      data: {
        barcode: rows[0].barcode,
        product_name: rows[0].product_name,
        kgs_ltr: rows[0].kgs_ltr,
        selling_price: Number(rows[0].selling_price), // price shown = earliest batch's price
        total_available: totalAvailable,
        batches: rows.map(r => ({
          batch_info: r.batch_info,
          selling_price: Number(r.selling_price),
          purchasing_price: Number(r.purchasing_price),
          expire_date: r.expire_date,
          available: Number(r.available)
        }))
      }
    });
  } catch (err) {
    console.error('Error in GET /api/sales/product/:barcode:', err);
    res.status(500).json({ error: 'Failed to fetch product' });
  }
});

// ============================================================
// Background helper: looks up customer email and sends invoice.
// Runs AFTER the checkout response has already been sent to the
// frontend, so the user never waits on email/SMTP.
// Uses its own pool connection (checkout's conn is already released).
// ============================================================
async function sendInvoiceEmailInBackground(shopId, invoiceNo, customerMobile, savedRows, grandTotal) {
  if (!customerMobile) return;
  try {
    const [custRows] = await pool.query(
      `SELECT gmail FROM customers WHERE whatsapp_no = ? AND shop_id = ?`,
      [customerMobile, shopId]
    );
    if (custRows.length === 0 || !custRows[0].gmail) {
      return; // no email on file, nothing to send
    }

    const itemsHtml = savedRows.map(r =>
      `<p>${r.product_name} x${r.quantity} - ₹${r.total_amount}</p>`
    ).join('');

    try {
      await sendInvoiceEmail(custRows[0].gmail, invoiceNo, itemsHtml, grandTotal);
      await pool.query(
        `UPDATE sales SET email_status = 'sent' WHERE invoice_no = ? AND shop_id = ?`,
        [invoiceNo, shopId]
      );
      console.log(`Invoice email sent for ${invoiceNo}`);
    } catch (mailErr) {
      console.error(`Email send failed for ${invoiceNo}:`, mailErr);
      await pool.query(
        `UPDATE sales SET email_status = 'failed' WHERE invoice_no = ? AND shop_id = ?`,
        [invoiceNo, shopId]
      );
    }
  } catch (lookupErr) {
    console.error(`Customer email lookup failed for ${invoiceNo}:`, lookupErr);
  }
}

// ============================================================
// POST /api/sales/checkout
// Saves a full cart as one sale (invoice). Inserts ONE sales row
// per cart item PER BATCH consumed (FIFO across batches if a
// single batch doesn't have enough stock), and deducts stock from
// stock_live_status at the employee's location.
//
// Responds to the frontend IMMEDIATELY after the DB transaction
// commits. Invoice email (Feature 2) is sent afterwards in the
// background — checkout no longer waits on SMTP.
//
// Body: {
//   shop_id, location ('J1'|'J2'), sold_by (emp_id),
//   payment_mode, customer_mobile (optional),
//   items: [{ barcode, product_name, quantity, selling_price, discount }]
// }
// ============================================================
router.post('/checkout', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const shopId = (req.body.shop_id || 'BSS001').trim().toUpperCase();
    const location = (req.body.location || '').trim().toUpperCase();
    const { sold_by, payment_mode, customer_mobile, items } = req.body;

    if (!['J1', 'J2'].includes(location)) {
      conn.release();
      return res.status(400).json({ error: 'Valid location (J1 or J2) is required' });
    }
    if (!sold_by || !Array.isArray(items) || items.length === 0) {
      conn.release();
      return res.status(400).json({ error: 'sold_by and at least one item are required' });
    }

    const availCol = location === 'J2' ? 'j2_available' : 'j1_available';
    const invoiceNo = 'INV' + Date.now();
    const savedRows = [];

    await conn.beginTransaction();

    for (const item of items) {
      const { barcode, quantity, discount } = item;
      let remainingQty = Number(quantity);
      const itemDiscount = Number(discount) || 0;

      if (!barcode || !remainingQty || remainingQty <= 0) {
        throw new Error(`Invalid item: ${JSON.stringify(item)}`);
      }

      const [batches] = await conn.query(
        `SELECT barcode, batch_info, product_name, kgs_ltr, selling_price, purchasing_price,
                ${availCol} AS available
         FROM stock_live_status
         WHERE barcode = ? AND shop_id = ? AND batch_status = 'ACTIVE' AND ${availCol} > 0
         ORDER BY expire_date ASC
         FOR UPDATE`,
        [barcode, shopId]
      );

      const totalAvailable = batches.reduce((sum, b) => sum + Number(b.available), 0);
      if (totalAvailable < remainingQty) {
        throw new Error(`Not enough stock for ${barcode}: need ${remainingQty}, have ${totalAvailable}`);
      }

      // Split discount proportionally across batches used, by quantity share
      let discountLeft = itemDiscount;
      let qtyLeftForDiscount = remainingQty;

      for (const batch of batches) {
        if (remainingQty <= 0) break;
        const takeQty = Math.min(remainingQty, Number(batch.available));
        const sellingPrice = Number(batch.selling_price);
        const purchasePrice = Number(batch.purchasing_price);

        // proportional discount for this slice
        const sliceDiscount = qtyLeftForDiscount > 0
          ? Math.round((discountLeft * (takeQty / qtyLeftForDiscount)) * 100) / 100
          : 0;
        discountLeft -= sliceDiscount;
        qtyLeftForDiscount -= takeQty;

        const totalAmount = (sellingPrice * takeQty) - sliceDiscount;
        const profit = ((sellingPrice - purchasePrice) * takeQty) - sliceDiscount;

        // Insert sale row for this batch slice
        await conn.query(
          `INSERT INTO sales
            (invoice_no, sale_date, barcode, batch_no, split_side, product_name, quantity, units,
             selling_price, purchase_price, discount, total_amount, profit, payment_mode,
             sold_by, created_at, status, shop_id, customer_mobile)
           VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), 'Completed', ?, ?)`,
          [invoiceNo, barcode, batch.batch_info, location, batch.product_name, takeQty,
           batch.kgs_ltr || '', sellingPrice, purchasePrice, sliceDiscount, totalAmount, profit,
           payment_mode || null, sold_by, shopId, customer_mobile || null]
        );

        // Deduct stock for this location + overall available_qty
        await conn.query(
          `UPDATE stock_live_status
           SET ${availCol} = ${availCol} - ?,
               available_qty = available_qty - ?
           WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
          [takeQty, takeQty, barcode, batch.batch_info, shopId]
        );

        savedRows.push({
          barcode, batch_info: batch.batch_info, product_name: batch.product_name,
          quantity: takeQty, selling_price: sellingPrice, discount: sliceDiscount,
          total_amount: totalAmount
        });

        remainingQty -= takeQty;
      }
    }

    const grandTotal = savedRows.reduce((sum, r) => sum + r.total_amount, 0);

    // Check (read-only, quick) whether this customer even has an email on
    // file, just so the frontend knows whether to expect an email at all.
    let hasEmail = false;
    if (customer_mobile) {
      const [custRows] = await conn.query(
        `SELECT gmail FROM customers WHERE whatsapp_no = ? AND shop_id = ?`,
        [customer_mobile, shopId]
      );
      hasEmail = !!(custRows.length > 0 && custRows[0].gmail);
    }

    await conn.commit();
    conn.release();

    // ---- Respond to frontend IMMEDIATELY (fast, no email wait) ----
    res.json({
      success: true,
      invoice_no: invoiceNo,
      items: savedRows,
      grand_total: grandTotal,
      has_email: hasEmail
    });

    // ---- Send invoice email in the background (fire-and-forget) ----
    if (hasEmail) {
      sendInvoiceEmailInBackground(shopId, invoiceNo, customer_mobile, savedRows, grandTotal);
    }
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error('Error in POST /api/sales/checkout:', err);
    res.status(500).json({ error: err.message || 'Failed to save sale' });
  }
});
// GET /api/sales/email-status/:invoice_no?shop_id=BSS001
router.get('/email-status/:invoice_no', async (req, res) => {
  try {
    const { invoice_no } = req.params;
    const shopId = (req.query.shop_id || 'BSS001').trim().toUpperCase();
    const [rows] = await pool.query(
      `SELECT email_status FROM sales WHERE invoice_no = ? AND shop_id = ? LIMIT 1`,
      [invoice_no, shopId]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Invoice not found' });
    res.json({ email_status: rows[0].email_status || 'pending' });
  } catch (err) {
    console.error('Error in GET /api/sales/email-status:', err);
    res.status(500).json({ error: 'Failed to fetch email status' });
  }
});
module.exports = router;
