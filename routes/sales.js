const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const { sendInvoiceEmail } = require('./utils/mailer');

// ===== MULTI-LOCATION HELPER =====
async function getShopLocations(conn, shopId) {
  const [rows] = await conn.query(
    `SELECT location_code FROM locations WHERE shop_id = ? ORDER BY location_code`,
    [shopId]
  );
  return rows.map(r => String(r.location_code).trim().toUpperCase());
}

router.get('/products', async (req, res) => {
  try {
        if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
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
       if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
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
  query += ' AND s.created_at >= ?';
  params.push(`${from} 00:00:00`);
}
if (to) {
  query += ' AND s.created_at <= ?';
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
// GET /api/sales/product/:barcode
// FIX (Full Sharing bug): previously always checked/returned
// j1_available or j2_available even for Full Sharing batches,
// which are two independent (wrong) pools. Now: for a batch
// whose split_mode is 'Full Sharing', the single shared
// available_qty column is used instead, for both J1 and J2.
// Split/Manual batches are unaffected (still use j1/j2_available).
// ============================================================
router.get('/product/:barcode', async (req, res) => {
  try {
    const { barcode } = req.params;    
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const location = (req.query.location || '').trim().toUpperCase();

        const shopLocations = await getShopLocations(pool, shopId);
    if (!shopLocations.includes(location)) {
      return res.status(400).json({ error: 'Valid location for this shop is required' });
    }

    // Available qty per batch for THIS location (from stock_location_split)
    const [rows] = await pool.query(
      `SELECT sls.barcode, sls.batch_info, sls.product_name, sls.kgs_ltr, sls.selling_price,
              sls.purchasing_price, sls.expire_date, sls.split_mode, sls.available_qty,
              sls.discount_percent, sp.available_qty AS loc_available
       FROM stock_live_status sls
       LEFT JOIN stock_location_split sp
         ON sp.barcode = sls.barcode AND sp.batch_no = sls.batch_info
        AND sp.shop_id = sls.shop_id AND sp.location_code = ?
       WHERE sls.barcode = ? AND sls.shop_id = ? AND sls.batch_status = 'ACTIVE'
       ORDER BY sls.expire_date ASC`,
      [location, barcode, shopId]
    );

    // Compute the correct "available" per batch depending on its split_mode,
    // then drop batches that have nothing left.
    const usable = rows
      .map(r => ({
        ...r,
        available: r.split_mode === 'Full Sharing'
          ? Number(r.available_qty)
                    : (Number(r.loc_available) || 0)
      }))
      .filter(r => r.available > 0);

    if (usable.length === 0) {
      return res.status(404).json({ error: 'Product not found or out of stock at this location' });
    }

    const totalAvailable = usable.reduce((sum, r) => sum + r.available, 0);

    res.json({
      data: {
        barcode: usable[0].barcode,
        product_name: usable[0].product_name,
        kgs_ltr: usable[0].kgs_ltr,
                selling_price: Number(usable[0].selling_price),
        discount_percent: Number(usable[0].discount_percent) || 0,
        total_available: totalAvailable,
        batches: usable.map(r => ({
          batch_info: r.batch_info,
          selling_price: Number(r.selling_price),
          purchasing_price: Number(r.purchasing_price),
          expire_date: r.expire_date,
          available: r.available
        }))
      }
    });
  } catch (err) {
    console.error('Error in GET /api/sales/product/:barcode:', err);
    res.status(500).json({ error: 'Failed to fetch product' });
  }
});

// ============================================================
// Background helper: looks up customer name + email and sends
// a PDF invoice email. Runs AFTER the checkout response has
// already been sent, so the user never waits on it.
// ============================================================
async function sendInvoiceEmailInBackground(shopId, invoiceNo, customerMobile, savedRows, grandTotal, paymentMode, paidAmount, due, oldDue, appliedOldDue) {
  if (!customerMobile) return;
  try {
    const [custRows] = await pool.query(
      `SELECT customer_name, gmail FROM customers WHERE whatsapp_no = ? AND shop_id = ?`,
      [customerMobile, shopId]
    );
    if (custRows.length === 0 || !custRows[0].gmail) {
      return; // no email on file, nothing to send
    }

    try {
            await sendInvoiceEmail(custRows[0].gmail, {
        invoiceNo,
        customerName: custRows[0].customer_name,
        customerPhone: customerMobile,
        paymentMode,
        items: savedRows,
        grandTotal,
                paidAmount,
        due,
        oldDue,
        appliedOldDue
      }, shopId);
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
// FIX (Full Sharing bug):
//  - OLD: always selected/checked/deducted j1_available or
//    j2_available depending on which location was selling.
//    For Full Sharing batches this meant J1 and J2 each had
//    their OWN 10 units to sell from, instead of one shared
//    pool of 10 -> combined sales could exceed real stock
//    (e.g. 10 total but 11 sold -> available_qty went to -1).
//  - NEW: for a batch whose split_mode = 'Full Sharing', the
//    single shared available_qty column is what gets checked
//    (must be > 0) and deducted, regardless of whether the
//    sale is happening at J1 or J2. Because this happens
//    inside the same row-locked (FOR UPDATE) transaction,
//    two locations selling the last shared unit at the same
//    time can no longer both succeed.
//  - Split/Manual batches are unaffected: they still use their
//    own j1_available / j2_available column as before.
//
// DUE/CREDIT FEATURE (updated):
//  - Body may include: paid_amount (number or null/undefined =
//    "fully paid"), apply_old_due (boolean — kept for
//    backward-compatibility with the frontend, but no longer
//    controls whether old due is included below).
//  - effective_total = grand_total + old_due
//    (old due/credit from customers.due_amount is now ALWAYS
//    folded into the bill automatically, so it can never be
//    silently lost even if the cashier forgets to click
//    "Add Due" on the frontend.)
//  - new_due = effective_total - paid_amount (finalPaid)
//  - paid_amount + due are stamped onto every sales row of this
//    invoice, and customers.due_amount is updated to new_due.
// ============================================================
router.post('/checkout', async (req, res) => {
    const conn = await pool.getConnection();
  try {
    if (!req.body.shop_id) {
      conn.release();
      return res.status(400).json({ error: 'shop_id is required' });
    }
    const shopId = req.body.shop_id.trim().toUpperCase();
    const location = (req.body.location || '').trim().toUpperCase();
    const { sold_by, payment_mode, customer_mobile, items, paid_amount, apply_old_due, client_ref } = req.body;

        const shopLocations = await getShopLocations(conn, shopId);
    if (!shopLocations.includes(location)) {
      conn.release();
      return res.status(400).json({ error: 'Valid location for this shop is required' });
    }
    if (!sold_by || !Array.isArray(items) || items.length === 0) {
      conn.release();
      return res.status(400).json({ error: 'sold_by and at least one item are required' });
    }
    const clientRef = client_ref ? String(client_ref).slice(0, 64) : null;
    if (clientRef) {
      const [dupRows] = await conn.query(
        `SELECT invoice_no, product_name, batch_no, quantity, selling_price, discount,
                total_amount, paid_amount, due, customer_mobile
         FROM sales WHERE shop_id = ? AND client_ref = ?`,
        [shopId, clientRef]
      );
      if (dupRows.length > 0) {
        const r2 = (n) => Math.round(n * 100) / 100;
        const dupGrand = r2(dupRows.reduce((s, r) => s + Number(r.total_amount), 0));
        const dupPaid = Number(dupRows[0].paid_amount) || 0;
        const dupDue = Number(dupRows[0].due) || 0;
        const dupEffective = r2(dupPaid + dupDue);
        let dupHasEmail = false;
        if (dupRows[0].customer_mobile) {
          const [c] = await conn.query(
            `SELECT gmail FROM customers WHERE whatsapp_no = ? AND shop_id = ?`,
            [dupRows[0].customer_mobile, shopId]
          );
          dupHasEmail = c.length > 0 && !!c[0].gmail;
        }
        conn.release();
        return res.json({
          success: true,
          duplicate: true,
          invoice_no: dupRows[0].invoice_no,
          items: dupRows.map(r => ({
            batch_info: r.batch_no,
            product_name: r.product_name,
            quantity: Number(r.quantity),
            selling_price: Number(r.selling_price),
            discount: Number(r.discount),
            total_amount: Number(r.total_amount)
          })),
          grand_total: dupGrand,
          old_due: r2(dupEffective - dupGrand),
          effective_total: dupEffective,
          paid_amount: dupPaid,
          due: dupDue,
          has_email: dupHasEmail
        });
      }
    }
        // Old backup column (only exists for J1 / J2). Other locations use the new table only.
    const oldCol = location === 'J1' ? 'j1_available' : (location === 'J2' ? 'j2_available' : null);
    const invoiceNo = 'INV' + Date.now();
    const savedRows = [];

    await conn.beginTransaction();

        for (const item of items) {
      const { barcode, quantity, discount, discount_percent } = item;
      let remainingQty = Number(quantity);
      const itemDiscount = Number(discount) || 0;
      const itemDiscountPct = Number(discount_percent) || 0;
      if (!barcode || !remainingQty || remainingQty <= 0) {
        throw new Error(`Invalid item: ${JSON.stringify(item)}`);
      }

      // Lock every ACTIVE batch for this barcode (regardless of split_mode),
      // then work out the correct "available" per batch in JS below.
      const [rawBatches] = await conn.query(
        `SELECT barcode, batch_info, product_name, kgs_ltr, selling_price, purchasing_price, Product_Image,
                split_mode, j1_available, j2_available, available_qty
         FROM stock_live_status
         WHERE barcode = ? AND shop_id = ? AND batch_status = 'ACTIVE'
         ORDER BY expire_date ASC
         FOR UPDATE`,
        [barcode, shopId]
      );

            // This location's own stock per batch (from stock_location_split), row-locked too
      const [locRows] = await conn.query(
        `SELECT batch_no, available_qty FROM stock_location_split
         WHERE barcode = ? AND shop_id = ? AND location_code = ?
         FOR UPDATE`,
        [barcode, shopId, location]
      );
      const locAvail = {};
      locRows.forEach(r => { locAvail[r.batch_no] = Number(r.available_qty) || 0; });

      const batches = rawBatches
        .map(b => ({
          ...b,
          available: b.split_mode === 'Full Sharing'
            ? Number(b.available_qty)
            : (locAvail[b.batch_info] || 0)
        }))
        .filter(b => b.available > 0);

      const totalAvailable = batches.reduce((sum, b) => sum + b.available, 0);
      if (totalAvailable < remainingQty) {
        throw new Error(`Not enough stock for ${barcode}: need ${remainingQty}, have ${totalAvailable}`);
      }

      let discountLeft = itemDiscount;
      let qtyLeftForDiscount = remainingQty;

      for (const batch of batches) {
        if (remainingQty <= 0) break;
        const takeQty = Math.min(remainingQty, batch.available);
        const sellingPrice = Number(batch.selling_price);
        const purchasePrice = Number(batch.purchasing_price);

        const sliceDiscount = qtyLeftForDiscount > 0
          ? Math.round((discountLeft * (takeQty / qtyLeftForDiscount)) * 100) / 100
          : 0;
        discountLeft -= sliceDiscount;
        qtyLeftForDiscount -= takeQty;

        const totalAmount = (sellingPrice * takeQty) - sliceDiscount;
        const profit = ((sellingPrice - purchasePrice) * takeQty) - sliceDiscount;

                await conn.query(
          `INSERT INTO sales
            (invoice_no, sale_date, barcode, batch_no, split_side, product_name, quantity, units,
             selling_price, purchase_price, discount, discount_percent, total_amount, profit, payment_mode,
             sold_by, created_at, status, shop_id, customer_mobile)
           VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), 'Completed', ?, ?)`,
          [invoiceNo, barcode, batch.batch_info, location, batch.product_name, takeQty,
           batch.kgs_ltr || '', sellingPrice, purchasePrice, sliceDiscount, itemDiscountPct, totalAmount, profit,
           payment_mode || null, sold_by, shopId, customer_mobile || null]
        );

        if (batch.split_mode === 'Full Sharing') {
          // Shared pool: only the single shared column is deducted.
          await conn.query(
            `UPDATE stock_live_status
             SET available_qty = available_qty - ?
             WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
            [takeQty, barcode, batch.batch_info, shopId]
          );
                } else {
          // Split/Manual: deduct the overall total (+ old backup column for J1/J2)
          if (oldCol) {
            await conn.query(
              `UPDATE stock_live_status
               SET ${oldCol} = ${oldCol} - ?,
                   available_qty = available_qty - ?
               WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
              [takeQty, takeQty, barcode, batch.batch_info, shopId]
            );
          } else {
            await conn.query(
              `UPDATE stock_live_status
               SET available_qty = available_qty - ?
               WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
              [takeQty, barcode, batch.batch_info, shopId]
            );
          }
          // Deduct this location's row in the new table
          await conn.query(
            `UPDATE stock_location_split
             SET available_qty = available_qty - ?
             WHERE barcode = ? AND batch_no = ? AND shop_id = ? AND location_code = ?`,
            [takeQty, barcode, batch.batch_info, shopId, location]
          );
        }

        savedRows.push({
  barcode, batch_info: batch.batch_info, product_name: batch.product_name,
  quantity: takeQty, selling_price: sellingPrice, discount: sliceDiscount,
  total_amount: totalAmount, product_image: batch.Product_Image || null
});

        remainingQty -= takeQty;
      }
    }

    const grandTotal = savedRows.reduce((sum, r) => sum + r.total_amount, 0);

    // ---- Due/Credit calculation ----
    let hasEmail = false;
    let oldDue = 0;
    if (customer_mobile) {
      const [custRows] = await conn.query(
        `SELECT gmail, due_amount FROM customers WHERE whatsapp_no = ? AND shop_id = ?`,
        [customer_mobile, shopId]
      );
      if (custRows.length > 0) {
        hasEmail = !!custRows[0].gmail;
        oldDue = Number(custRows[0].due_amount) || 0;
      }
    }

    // Old due/credit is now ALWAYS folded into the effective total
    // automatically (no longer gated behind apply_old_due), so it can
    // never be silently overwritten/lost if the cashier forgets to
    // click "Add Due" on the frontend.
    const effectiveTotal = grandTotal + oldDue;
    const finalPaid = (paid_amount === null || paid_amount === undefined || paid_amount === '')
      ? effectiveTotal
      : Number(paid_amount);
    const newDue = Math.round((effectiveTotal - finalPaid) * 100) / 100;

    // Stamp paid_amount + due (invoice-level) onto every item row of this
    // sale, same pattern already used for payment_mode.
    await conn.query(
           `UPDATE sales SET paid_amount = ?, due = ?, client_ref = ? WHERE invoice_no = ? AND shop_id = ?`,
      [finalPaid, newDue, clientRef, invoiceNo, shopId]
    );

    if (customer_mobile) {
      await conn.query(
        `UPDATE customers SET due_amount = ?, due_updated_at = NOW()
         WHERE whatsapp_no = ? AND shop_id = ?`,
        [newDue, customer_mobile, shopId]
      );
    }

    await conn.commit();
    conn.release();

    res.json({
      success: true,
      invoice_no: invoiceNo,
      items: savedRows,
      grand_total: grandTotal,
      old_due: oldDue,
      effective_total: effectiveTotal,
      paid_amount: finalPaid,
      due: newDue,
      has_email: hasEmail
    });

    if (hasEmail) {
      sendInvoiceEmailInBackground(shopId, invoiceNo, customer_mobile, savedRows, grandTotal, payment_mode, finalPaid, newDue, oldDue, !!apply_old_due);
    }
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error('Error in POST /api/sales/checkout:', err);
    res.status(500).json({ error: err.message || 'Failed to save sale' });
  }
});

router.get('/email-status/:invoice_no', async (req, res) => {
  try {
    const { invoice_no } = req.params;
        if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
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
// ============================================================
// Add this route into your existing routes/sales.js
// (paste it above the line: module.exports = router;)
// ============================================================

router.get('/analytics', async (req, res) => {
  try {
        if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const { from, to, emp_id } = req.query;

    // ---- Shared WHERE clause, reused by every query below ----
    // Every query in this route starts from this SAME filter, so shop_id
    // (and date/staff filters, if given) apply identically everywhere —
    // no query can accidentally skip the shop scoping.
    let where = ' WHERE shop_id = ? ';
    const baseParams = [shopId];

    if (from) { where += ' AND created_at >= ? '; baseParams.push(`${from} 00:00:00`); }
    if (to)   { where += ' AND created_at <= ? '; baseParams.push(`${to} 23:59:59`); }
    if (emp_id) {
      const ids = emp_id.split(',').map(s => s.trim()).filter(Boolean);
      where += ` AND sold_by IN (${ids.map(() => '?').join(',')}) `;
      baseParams.push(...ids);
    }

    // ---- 1. Summary cards: revenue, orders, items sold, profit ----
    const [summaryRows] = await pool.query(
      `SELECT
         COUNT(DISTINCT invoice_no) AS orders,
         COALESCE(SUM(total_amount), 0) AS revenue,
         COALESCE(SUM(quantity), 0) AS itemsSold,
         COALESCE(SUM(profit), 0) AS profit
       FROM sales ${where}`,
      baseParams
    );
    const s = summaryRows[0];
    const revenue = Number(s.revenue);
    const profit = Number(s.profit);
    const marginPct = revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0;

    // ---- 2. Revenue trend (by day) ----
    const [trendRows] = await pool.query(
      `SELECT DATE(created_at) AS day, SUM(total_amount) AS revenue
       FROM sales ${where}
       GROUP BY DATE(created_at)
       ORDER BY day ASC`,
      baseParams
    );

    // ---- 3. Payment method breakdown ----
    const [paymentRows] = await pool.query(
      `SELECT payment_mode, SUM(total_amount) AS amount
       FROM sales ${where}
       GROUP BY payment_mode`,
      baseParams
    );

    // ---- 4. Top 5 products by quantity sold ----
    const [topProducts] = await pool.query(
      `SELECT product_name, SUM(quantity) AS qty
       FROM sales ${where}
       GROUP BY product_name
       ORDER BY qty DESC
       LIMIT 5`,
      baseParams
    );

    // ---- 5. Bottom 5 products by quantity sold ----
    const [bottomProducts] = await pool.query(
      `SELECT product_name, SUM(quantity) AS qty
       FROM sales ${where}
       GROUP BY product_name
       ORDER BY qty ASC
       LIMIT 5`,
      baseParams
    );

    // ---- 6. Sales by staff (by quantity) ----
    const [staffSales] = await pool.query(
      `SELECT sold_by, SUM(quantity) AS qty
       FROM sales ${where}
       GROUP BY sold_by
       ORDER BY qty DESC`,
      baseParams
    );

    // ---- 7. Recent transactions ----
    const [recentTx] = await pool.query(
      `SELECT product_name, quantity, total_amount, sold_by, created_at
       FROM sales ${where}
       ORDER BY created_at DESC
       LIMIT 10`,
      baseParams
    );

    res.json({
      data: {
        summary: {
          revenue,
          orders: Number(s.orders),
          itemsSold: Number(s.itemsSold),
          profit,
          marginPct
        },
        revenueTrend: trendRows.map(r => ({
          day: r.day,
          revenue: Number(r.revenue)
        })),
        paymentBreakdown: paymentRows.map(r => ({
          mode: r.payment_mode || 'Unknown',
          amount: Number(r.amount)
        })),
        topProducts: topProducts.map(r => ({
          product: r.product_name,
          qty: Number(r.qty)
        })),
        bottomProducts: bottomProducts.map(r => ({
          product: r.product_name,
          qty: Number(r.qty)
        })),
        staffSales: staffSales.map(r => ({
          empId: r.sold_by,
          qty: Number(r.qty)
        })),
        recentTransactions: recentTx.map(r => ({
          product: r.product_name,
          quantity: Number(r.quantity),
          amount: Number(r.total_amount),
          soldBy: r.sold_by,
          createdAt: r.created_at
        }))
      }
    });
  } catch (err) {
    console.error('Error in GET /api/sales/analytics:', err);
    res.status(500).json({ error: 'Failed to fetch sales analytics' });
  }
});
module.exports = router;
