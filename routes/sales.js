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
// Supports location = a real location code, OR 'ALL' (nursery
// owner combined view): for 'ALL', sls.available_qty already
// holds the total across every location (it's decremented on
// every sale regardless of split mode), so no per-location join
// filter is needed — we just read available_qty directly.
// ============================================================
router.get('/product/:barcode', async (req, res) => {
  try {
    const { barcode } = req.params;
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const location = (req.query.location || '').trim().toUpperCase();

    const shopLocations = await getShopLocations(pool, shopId);
    const isAll = location === 'ALL';
    if (!isAll && !shopLocations.includes(location)) {
      return res.status(400).json({ error: 'Valid location for this shop is required' });
    }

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
      [isAll ? null : location, barcode, shopId]
    );

    const usable = rows
      .map(r => ({
        ...r,
        available: (isAll || r.split_mode === 'Full Sharing')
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
//
// Supports location = a real location code, OR 'ALL' (nursery
// owner combined selling): for 'ALL', a batch's takeQty is
// spread across whichever locations actually have stock for
// that batch (largest available first), each recorded as its
// own sales row (split_side = that location) and deducted from
// stock_location_split / j1_available / j2_available correctly.
// Full Sharing batches are unaffected either way — they always
// deduct the single shared available_qty column.
//
// DUE/CREDIT: old due/credit from customers.due_amount is
// always folded into the effective total automatically.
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
    const isAllLocation = location === 'ALL';
    if (!isAllLocation && !shopLocations.includes(location)) {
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

      // For ALL: lock every location's row for this barcode (no location_code
      // filter), grouped per batch, so we can deduct across multiple locations.
      const [locRows] = isAllLocation
        ? await conn.query(
            `SELECT batch_no, location_code, available_qty FROM stock_location_split
             WHERE barcode = ? AND shop_id = ? FOR UPDATE`,
            [barcode, shopId]
          )
        : await conn.query(
            `SELECT batch_no, available_qty FROM stock_location_split
             WHERE barcode = ? AND shop_id = ? AND location_code = ? FOR UPDATE`,
            [barcode, shopId, location]
          );

      const locAvail = {};
      const locSplitsByBatch = {};
      locRows.forEach(r => {
        if (isAllLocation) {
          if (!locSplitsByBatch[r.batch_no]) locSplitsByBatch[r.batch_no] = [];
          locSplitsByBatch[r.batch_no].push({ location_code: r.location_code, available_qty: Number(r.available_qty) || 0 });
        } else {
          locAvail[r.batch_no] = Number(r.available_qty) || 0;
        }
      });

      const batches = rawBatches
        .map(b => ({
          ...b,
          available: b.split_mode === 'Full Sharing'
            ? Number(b.available_qty)
            : (isAllLocation
                ? (locSplitsByBatch[b.batch_info] || []).reduce((s, x) => s + x.available_qty, 0)
                : (locAvail[b.batch_info] || 0))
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

        // Sub-chunks: which location(s) this batch's takeQty is deducted from.
        // Single-location sale / Full Sharing: one chunk. ALL: split across
        // whichever locations have stock for this batch (largest first).
        let subChunks;
        if (batch.split_mode === 'Full Sharing' || !isAllLocation) {
          subChunks = [{ location_code: location, qty: takeQty }];
        } else {
          subChunks = [];
          let left = takeQty;
          const locsForBatch = (locSplitsByBatch[batch.batch_info] || [])
            .slice().sort((a, b) => b.available_qty - a.available_qty);
          for (const lc of locsForBatch) {
            if (left <= 0) break;
            const use = Math.min(left, lc.available_qty);
            if (use <= 0) continue;
            subChunks.push({ location_code: lc.location_code, qty: use });
            lc.available_qty -= use;
            left -= use;
          }
        }

        let discLeftForBatch = sliceDiscount;
        let qtyLeftForBatchDiscount = takeQty;

        for (const chunk of subChunks) {
          const chunkQty = chunk.qty;
          if (chunkQty <= 0) continue;
          const chunkDiscount = qtyLeftForBatchDiscount > 0
            ? Math.round((discLeftForBatch * (chunkQty / qtyLeftForBatchDiscount)) * 100) / 100
            : 0;
          discLeftForBatch -= chunkDiscount;
          qtyLeftForBatchDiscount -= chunkQty;

          const chunkAmount = (sellingPrice * chunkQty) - chunkDiscount;
          const chunkProfit = ((sellingPrice - purchasePrice) * chunkQty) - chunkDiscount;

          await conn.query(
            `INSERT INTO sales
              (invoice_no, sale_date, barcode, batch_no, split_side, product_name, quantity, units,
               selling_price, purchase_price, discount, discount_percent, total_amount, profit, payment_mode,
               sold_by, created_at, status, shop_id, customer_mobile)
             VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), 'Completed', ?, ?)`,
            [invoiceNo, barcode, batch.batch_info, chunk.location_code, batch.product_name, chunkQty,
             batch.kgs_ltr || '', sellingPrice, purchasePrice, chunkDiscount, itemDiscountPct, chunkAmount, chunkProfit,
             payment_mode || null, sold_by, shopId, customer_mobile || null]
          );

          if (batch.split_mode === 'Full Sharing') {
            await conn.query(
              `UPDATE stock_live_status
               SET available_qty = available_qty - ?
               WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
              [chunkQty, barcode, batch.batch_info, shopId]
            );
          } else {
            const chunkOldCol = chunk.location_code === 'J1' ? 'j1_available' : (chunk.location_code === 'J2' ? 'j2_available' : null);
            if (chunkOldCol) {
              await conn.query(
                `UPDATE stock_live_status
                 SET ${chunkOldCol} = ${chunkOldCol} - ?,
                     available_qty = available_qty - ?
                 WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
                [chunkQty, chunkQty, barcode, batch.batch_info, shopId]
              );
            } else {
              await conn.query(
                `UPDATE stock_live_status
                 SET available_qty = available_qty - ?
                 WHERE barcode = ? AND batch_info = ? AND shop_id = ?`,
                [chunkQty, barcode, batch.batch_info, shopId]
              );
            }
            await conn.query(
              `UPDATE stock_location_split
               SET available_qty = available_qty - ?
               WHERE barcode = ? AND batch_no = ? AND shop_id = ? AND location_code = ?`,
              [chunkQty, barcode, batch.batch_info, shopId, chunk.location_code]
            );
          }

          savedRows.push({
            barcode, batch_info: batch.batch_info, product_name: batch.product_name,
            quantity: chunkQty, selling_price: sellingPrice, discount: chunkDiscount,
            total_amount: chunkAmount, product_image: batch.Product_Image || null
          });
        }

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

    const effectiveTotal = grandTotal + oldDue;
    const finalPaid = (paid_amount === null || paid_amount === undefined || paid_amount === '')
      ? effectiveTotal
      : Number(paid_amount);
    const newDue = Math.round((effectiveTotal - finalPaid) * 100) / 100;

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

router.get('/analytics', async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const { from, to, emp_id } = req.query;

    // ---- Shared WHERE clause, reused by every query below ----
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
