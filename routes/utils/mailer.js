
Mailer · JS
// utils/mailer.js
// Generates a PDF invoice (approved design) and sends it via Brevo (HTTPS API)
 
const brevo = require('@getbrevo/brevo');
const PDFDocument = require('pdfkit');
const pool = require('../../db/pool');
 
const brevoClient = new brevo.TransactionalEmailsApi();
brevoClient.authentications.apiKey.apiKey = process.env.BREVO_API_KEY;
 
const SENDER_EMAIL = 'jeevan2004dj@gmail.com';
 
const GREEN = '#639922';
const GREEN_DARK = '#173404';
const GREEN_TEXT = '#3B6D11';
const GREEN_BG = '#EAF3DE';
const PEACH_BG = '#FAECE7';
const PEACH_TEXT = '#4A1B0C';
const PEACH_TEXT_SOFT = '#993C1D';
const BLUE_BG = '#E6F1FB';
const BLUE_TEXT = '#0C447C';
const RED_TEXT = '#A32D2D';
const INK = '#1A1D24';
const INK_SOFT = '#667085';
const INK_MUTED = '#98A2B3';
const BORDER = '#ECEEEC';
const BORDER_STRONG = '#D3D1C7';
 
// ------------------------------------------------------------------
// Narrow, receipt-style page. Width is fixed (looks correct on any
// device, since it's already compact rather than trying to detect
// screen size). Height is calculated per-invoice below, from the
// actual number of items, so short bills produce short PDFs and long
// bills produce taller PDFs — no leftover blank space either way.
// ------------------------------------------------------------------
const PAGE_W = 400;
const CARD_MARGIN_X = 30;   // left/right margin around the card
const CARD_X = CARD_MARGIN_X;
const CARD_W = PAGE_W - CARD_MARGIN_X * 2; // 340
const INNER_PAD = 16;
const INNER_X = CARD_X + INNER_PAD;
const INNER_W = CARD_W - INNER_PAD * 2;    // 308
const TOP_MARGIN = 40;
const BOTTOM_MARGIN = 20;
 
function fmtRs(n) {
  return `Rs.${(Number(n) || 0).toFixed(0)}`;
}
 
// ------------------------------------------------------------------
// DUE/CREDIT FEATURE:
// Works out what the "Bill total ... Due/Credit/Settled" line under
// the amount-paid box should say, from the invoice's paid_amount and
// due (as saved on the sales row). Also builds the small breakdown
// line shown when an old due OR an old credit was applied to this
// invoice (apply_old_due was true).
//
// Old DUE (positive):
//   Bill total = new bill + old due (e.g. Rs.500 + Rs.300 = Rs.800),
//   breakdown: "New bill Rs.500 + old due Rs.300".
//
// FIX - old CREDIT (negative):
//   Previously the negative old credit was added into Bill total, so
//   a Rs.19 bill with Rs.22 old credit showed "Bill total: Rs.-3",
//   hiding the real purchase amount. Now a credit is NEVER merged into
//   Bill total. Bill total stays the real purchase (Rs.19), the
//   breakdown line explains the credit ("New bill Rs.19 - old credit
//   Rs.22"), and the status line shows the leftover ("Credit: Rs.3").
// ------------------------------------------------------------------
function computeDueLine({ grandTotal, paidAmount, due, oldDue, appliedOldDue }) {
  const oldDueNum = appliedOldDue ? (Number(oldDue) || 0) : 0;
 
  // Only an old DUE (positive) is added into Bill total.
  // An old CREDIT (negative) is never merged - Bill total stays the real purchase.
  const billTotal = oldDueNum > 0 ? grandTotal + oldDueNum : grandTotal;
  const dueVal = Number(due) || 0;
 
  let statusLabel;
  let statusValue;
  let statusColor;
  if (Math.abs(dueVal) < 0.01) {
    statusLabel = 'Settled';
    statusValue = null;
    statusColor = GREEN_TEXT;
  } else if (dueVal > 0) {
    statusLabel = 'Due';
    statusValue = fmtRs(dueVal);
    statusColor = RED_TEXT;
  } else {
    statusLabel = 'Credit';
    statusValue = fmtRs(Math.abs(dueVal));
    statusColor = GREEN_TEXT;
  }
 
  // Breakdown line now shows for BOTH old due and old credit.
  let breakdownText = null;
  if (oldDueNum > 0) {
    breakdownText = `New bill ${fmtRs(grandTotal)} + old due ${fmtRs(oldDueNum)}`;
  } else if (oldDueNum < 0) {
    breakdownText = `New bill ${fmtRs(grandTotal)} - old credit ${fmtRs(Math.abs(oldDueNum))}`;
  }
 
  return { billTotal, statusLabel, statusValue, statusColor, breakdownText };
}
 
async function fetchImageBuffer(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const arrBuf = await res.arrayBuffer();
    return Buffer.from(arrBuf);
  } catch (e) {
    return null;
  }
}
 
function drawDashedDivider(doc, x1, x2, y) {
  doc.save();
  doc.dash(2, { space: 2 });
  doc.moveTo(x1, y).lineTo(x2, y).strokeColor(BORDER).lineWidth(1).stroke();
  doc.undash();
  doc.restore();
}
 
// ------------------------------------------------------------------
// Mirrors the exact vertical steps used in the real drawing pass
// below, but does no drawing itself — just adds up heights so we
// know the final page height BEFORE creating the PDFDocument
// (PDFKit needs the page size at creation time, it can't be resized
// mid-way through).
// ------------------------------------------------------------------
function calculateContentHeight(items, hasSavedTag, dueLine) {
  let y = TOP_MARGIN;
  y += 24;  // card top padding
  y += 18;  // shop name line
  y += 24;  // meta line
 
  const boxH = 110;
  y += boxH + 14; // amount-paid box (fixed height whether or not the "saved" tag shows)
 
  // Bill total / Due / Credit / Settled line, + optional breakdown line above it
  y += dueLine.breakdownText ? 14 : 0;
  y += 20;
  y += 10; // gap after
 
  const custBoxH = 42;
  y += custBoxH + 14;
 
  for (const item of items) {
    const hasDiscount = item.discount && item.discount > 0.01;
    const rowH = hasDiscount ? 48 : 34;
    y += rowH;
    y += 12; // divider gap
  }
 
  y += 4;   // pre thank-you gap
  y += 15;  // thank you line
  y += 18;  // visit again line + spacing
  y += 10;  // divider gap before address
  y += 12;  // address line
 
  y += 24;  // card bottom padding
  return y + BOTTOM_MARGIN;
}
 
async function buildInvoicePDF({ invoiceNo, customerName, customerPhone, paymentMode, items, grandTotal, paidAmount, due, oldDue, appliedOldDue, shopName, shopAddress }) {
  const subtotal = items.reduce((s, i) => s + (i.selling_price * i.quantity), 0);
  const totalDiscount = subtotal - grandTotal;
  const hasSavedTag = totalDiscount > 0.5;
 
  const amountPaidToShow = (paidAmount === null || paidAmount === undefined) ? grandTotal : Number(paidAmount);
  const dueLine = computeDueLine({
    grandTotal,
    paidAmount: amountPaidToShow,
    due: due === null || due === undefined ? 0 : due,
    oldDue,
    appliedOldDue
  });
 
  const pageH = calculateContentHeight(items, hasSavedTag, dueLine);
  const cardH = pageH - TOP_MARGIN - BOTTOM_MARGIN;
 
  const doc = new PDFDocument({ size: [PAGE_W, pageH], margin: 0 });
  const chunks = [];
  const donePromise = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
 
  let y = TOP_MARGIN;
 
  doc.roundedRect(CARD_X, y, CARD_W, cardH, 16).lineWidth(1.5).strokeColor(BORDER_STRONG).stroke();
 
  y += 24;
 
  doc.font('Helvetica-Bold').fontSize(13).fillColor(INK)
    .text(shopName || 'Shop', INNER_X, y, { width: INNER_W, align: 'center' });
  y += 18;
  const metaLine = `Invoice #${invoiceNo} \u00b7 ${new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`;
  doc.font('Helvetica').fontSize(9).fillColor(INK_MUTED)
    .text(metaLine, INNER_X, y, { width: INNER_W, align: 'center' });
  y += 24;
 
  const boxH = 110;
  doc.roundedRect(INNER_X, y, INNER_W, boxH, 12).fillColor(BLUE_BG).fill();
  const circleCx = INNER_X + INNER_W / 2;
  const circleCy = y + 28;
  doc.circle(circleCx, circleCy, 16).fillColor('#378ADD').fill();
  doc.save();
  doc.strokeColor('#ffffff').lineWidth(2).lineCap('round').lineJoin('round');
  doc.moveTo(circleCx - 7, circleCy)
     .lineTo(circleCx - 2, circleCy + 5)
     .lineTo(circleCx + 7, circleCy - 6)
     .stroke();
  doc.restore();
  doc.font('Helvetica').fontSize(9).fillColor('#185FA5')
    .text('Amount paid', INNER_X, y + 50, { width: INNER_W, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#042C53')
    .text(fmtRs(amountPaidToShow), INNER_X, y + 62, { width: INNER_W, align: 'center' });
 
  if (hasSavedTag) {
    const savedText = `You saved ${fmtRs(totalDiscount)} on this bill`;
    const savedW = doc.font('Helvetica').fontSize(9).widthOfString(savedText) + 20;
    const savedX = INNER_X + (INNER_W - savedW) / 2;
    doc.roundedRect(savedX, y + 88, savedW, 16, 8).fillColor('#ffffff').fill();
    doc.font('Helvetica').fontSize(9).fillColor(GREEN_TEXT)
      .text(savedText, savedX, y + 92, { width: savedW, align: 'center' });
  }
  y += boxH + 14;
 
  // ---- Bill total / Due / Credit / Settled line ----
  if (dueLine.breakdownText) {
    doc.font('Helvetica').fontSize(8.5).fillColor(INK_MUTED)
      .text(dueLine.breakdownText, INNER_X, y, { width: INNER_W });
    y += 14;
  }
  doc.font('Helvetica').fontSize(9.5).fillColor(INK_SOFT)
    .text(`Bill total: ${fmtRs(dueLine.billTotal)}`, INNER_X, y, { width: INNER_W / 2 });
  if (dueLine.statusValue) {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(dueLine.statusColor)
      .text(`${dueLine.statusLabel}: ${dueLine.statusValue}`, INNER_X + INNER_W / 2, y, { width: INNER_W / 2, align: 'right' });
  } else {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(dueLine.statusColor)
      .text(`${dueLine.statusLabel} \u2713`, INNER_X + INNER_W / 2, y, { width: INNER_W / 2, align: 'right' });
  }
  y += 20;
  y += 10;
 
  const custBoxH = 42;
  doc.roundedRect(INNER_X, y, INNER_W, custBoxH, 10).fillColor(PEACH_BG).fill();
  doc.font('Helvetica-Bold').fontSize(11).fillColor(PEACH_TEXT)
    .text(customerName || 'Walk-in customer', INNER_X + 14, y + 9);
  doc.font('Helvetica').fontSize(9).fillColor(PEACH_TEXT_SOFT)
    .text(customerPhone || '-', INNER_X + 14, y + 24);
 
  const modeLabel = paymentMode || '-';
  const modeW = doc.font('Helvetica').fontSize(9).widthOfString(modeLabel) + 20;
  doc.roundedRect(INNER_X + INNER_W - modeW - 14, y + 12, modeW, 18, 9).fillColor('#ffffff').fill();
  doc.font('Helvetica').fontSize(9).fillColor('#712B13')
    .text(modeLabel, INNER_X + INNER_W - modeW - 14, y + 17, { width: modeW, align: 'center' });
  y += custBoxH + 14;
 
  for (const item of items) {
    const rowTop = y;
    const imgSize = 34;
 
    let imgBuf = null;
    if (item.product_image) imgBuf = await fetchImageBuffer(item.product_image);
    if (imgBuf) {
      try {
        doc.save();
        doc.roundedRect(INNER_X, rowTop, imgSize, imgSize, 8).clip();
        doc.image(imgBuf, INNER_X, rowTop, { width: imgSize, height: imgSize, fit: [imgSize, imgSize] });
        doc.restore();
      } catch (e) {
        doc.roundedRect(INNER_X, rowTop, imgSize, imgSize, 8).fillColor('#F1EFE8').fill();
      }
    } else {
      doc.roundedRect(INNER_X, rowTop, imgSize, imgSize, 8).fillColor('#F1EFE8').fill();
    }
 
    const priceColW = 70;
    const textX = INNER_X + imgSize + 12;
    const textW = INNER_W - imgSize - 12 - priceColW;
 
    doc.font('Helvetica').fontSize(10.5).fillColor(INK)
      .text(item.product_name, textX, rowTop, { width: textW });
 
    const hasDiscount = item.discount && item.discount > 0.01;
    const unitOriginal = item.selling_price;
    let lineY = rowTop + 14;
 
    if (hasDiscount) {
      const unitDiscounted = unitOriginal - (item.discount / item.quantity);
      const origStr = fmtRs(unitOriginal);
      doc.font('Helvetica').fontSize(9).fillColor(INK_MUTED).text(origStr, textX, lineY, { continued: true });
      const strikeW = doc.widthOfString(origStr);
      doc.moveTo(textX, lineY + 4.5).lineTo(textX + strikeW, lineY + 4.5).strokeColor(INK_MUTED).lineWidth(0.6).stroke();
      doc.fillColor(GREEN_TEXT).text(`  ${fmtRs(unitDiscounted)} \u00b7 ${item.quantity} units`, { continued: false });
      lineY += 13;
      const pct = Math.round((item.discount / (unitOriginal * item.quantity)) * 100);
      doc.font('Helvetica').fontSize(8.5).fillColor(GREEN_TEXT)
        .text(`${pct}% off \u00b7 -${fmtRs(item.discount)}`, textX, lineY);
    } else {
      doc.font('Helvetica').fontSize(9).fillColor(INK_MUTED)
        .text(`${fmtRs(unitOriginal)} \u00b7 ${item.quantity} units`, textX, lineY);
    }
 
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK)
      .text(fmtRs(item.total_amount), INNER_X + INNER_W - priceColW, rowTop + 2, { width: priceColW, align: 'right' });
 
    const rowH = hasDiscount ? 48 : 34;
    y = rowTop + rowH;
    drawDashedDivider(doc, INNER_X, INNER_X + INNER_W, y);
    y += 12;
  }
 
  y += 4;
  doc.font('Helvetica').fontSize(10).fillColor(INK)
    .text('Thank you for shopping with us!', INNER_X, y, { width: INNER_W, align: 'center' });
  y += 15;
  doc.font('Helvetica').fontSize(9).fillColor(INK_SOFT)
    .text('Visit again', INNER_X, y, { width: INNER_W, align: 'center' });
  y += 18;
 
  doc.moveTo(INNER_X, y).lineTo(INNER_X + INNER_W, y).strokeColor(BORDER).lineWidth(1).stroke();
  y += 10;
  doc.font('Helvetica').fontSize(8.5).fillColor(INK_SOFT)
    .text(shopAddress || '', INNER_X, y, { width: INNER_W, align: 'center' });
 
  doc.end();
  return donePromise;
}
 
async function sendInvoiceEmail(toEmail, invoiceData, shopId) {
  if (!process.env.BREVO_API_KEY) {
    throw new Error('BREVO_API_KEY is missing/empty in env vars');
  }
  if (!toEmail) {
    throw new Error('No recipient email provided');
  }
 
  let shopName = 'Shop';
  let shopAddress = '';
  try {
    const [rows] = await pool.query(
      'SELECT shop_name, address FROM shop_info WHERE shop_id = ? LIMIT 1',
      [shopId]
    );
    if (rows.length > 0) {
      if (rows[0].shop_name) shopName = rows[0].shop_name;
      if (rows[0].address) shopAddress = rows[0].address;
    }
  } catch (err) {
    console.error('Failed to fetch shop_info for email:', err);
  }
 
  const pdfBuffer = await buildInvoicePDF({ ...invoiceData, shopName, shopAddress });
 
  const sendSmtpEmail = new brevo.SendSmtpEmail();
  sendSmtpEmail.sender = { name: shopName, email: SENDER_EMAIL };
  sendSmtpEmail.to = [{ email: toEmail }];
  sendSmtpEmail.subject = `Invoice ${invoiceData.invoiceNo} - ${shopName}`;
  sendSmtpEmail.htmlContent = `<p><b>Invoice: ${invoiceData.invoiceNo}</b></p><p>Please find your invoice attached.</p><p>Thank you for shopping with us! Visit again!</p>`;
  sendSmtpEmail.attachment = [
    {
      name: `${invoiceData.invoiceNo}.pdf`,
      content: pdfBuffer.toString('base64')
    }
  ];
 
  const result = await brevoClient.sendTransacEmail(sendSmtpEmail);
 
  console.log(`Email sent for ${invoiceData.invoiceNo} -> ${toEmail}, id: ${result.messageId}`);
  return result;
}
 
module.exports = { sendInvoiceEmail };
 
