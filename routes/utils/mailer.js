// utils/mailer.js
// Generates a PDF invoice (approved design) and sends it via Brevo (HTTPS API)

const SibApiV3Sdk = require('sib-api-v3-sdk');
const PDFDocument = require('pdfkit');
const pool = require('../../db/pool');

const defaultClient = SibApiV3Sdk.ApiClient.instance;
const apiKey = defaultClient.authentications['api-key'];
apiKey.apiKey = process.env.BREVO_API_KEY;
const brevoClient = new SibApiV3Sdk.TransactionalEmailsApi();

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
const INK = '#1A1D24';
const INK_SOFT = '#667085';
const INK_MUTED = '#98A2B3';
const BORDER = '#ECEEEC';
const BORDER_STRONG = '#D3D1C7';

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

async function buildInvoicePDF({ invoiceNo, customerName, customerPhone, paymentMode, items, grandTotal, shopName, shopAddress }) {
  const doc = new PDFDocument({ size: [595, 620], margin: 0 });
  const chunks = [];
  const donePromise = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const pageW = 595;
  const cardX = 60, cardW = 475;
  let y = 50;

  doc.roundedRect(cardX, y, cardW, 560, 16).lineWidth(1.5).strokeColor(BORDER_STRONG).stroke();

  const innerX = cardX + 20;
  const innerW = cardW - 40;
  y += 24;

  doc.font('Helvetica-Bold').fontSize(13).fillColor(INK)
    .text(shopName || 'Shop', innerX, y, { width: innerW, align: 'center' });
  y += 18;
  const metaLine = `Invoice #${invoiceNo} \u00b7 ${new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  doc.font('Helvetica').fontSize(9).fillColor(INK_MUTED)
    .text(metaLine, innerX, y, { width: innerW, align: 'center' });
  y += 24;

  const boxH = 110;
  doc.roundedRect(innerX, y, innerW, boxH, 12).fillColor(BLUE_BG).fill();
  const circleCx = innerX + innerW / 2;
  const circleCy = y + 28;
  doc.circle(circleCx, circleCy, 16).fillColor('#378ADD').fill();
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#ffffff')
    .text('\u2713', circleCx - 5, circleCy - 7);
  doc.font('Helvetica').fontSize(9).fillColor('#185FA5')
    .text('Amount paid', innerX, y + 50, { width: innerW, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#042C53')
    .text(`Rs.${grandTotal.toFixed(0)}`, innerX, y + 62, { width: innerW, align: 'center' });

  const subtotal = items.reduce((s, i) => s + (i.selling_price * i.quantity), 0);
  const totalDiscount = subtotal - grandTotal;
  if (totalDiscount > 0.5) {
    const savedText = `You saved Rs.${totalDiscount.toFixed(0)} on this bill`;
    const savedW = doc.font('Helvetica').fontSize(9).widthOfString(savedText) + 20;
    const savedX = innerX + (innerW - savedW) / 2;
    doc.roundedRect(savedX, y + 88, savedW, 16, 8).fillColor('#ffffff').fill();
    doc.font('Helvetica').fontSize(9).fillColor(GREEN_TEXT)
      .text(savedText, savedX, y + 92, { width: savedW, align: 'center' });
  }
  y += boxH + 14;

  const custBoxH = 42;
  doc.roundedRect(innerX, y, innerW, custBoxH, 10).fillColor(PEACH_BG).fill();
  doc.font('Helvetica-Bold').fontSize(11).fillColor(PEACH_TEXT)
    .text(customerName || 'Walk-in customer', innerX + 14, y + 9);
  doc.font('Helvetica').fontSize(9).fillColor(PEACH_TEXT_SOFT)
    .text(customerPhone || '-', innerX + 14, y + 24);

  const modeLabel = paymentMode || '-';
  const modeW = doc.font('Helvetica').fontSize(9).widthOfString(modeLabel) + 20;
  doc.roundedRect(innerX + innerW - modeW - 14, y + 12, modeW, 18, 9).fillColor('#ffffff').fill();
  doc.font('Helvetica').fontSize(9).fillColor('#712B13')
    .text(modeLabel, innerX + innerW - modeW - 14, y + 17, { width: modeW, align: 'center' });
  y += custBoxH + 14;

  for (const item of items) {
    const rowTop = y;
    const imgSize = 34;

    let imgBuf = null;
    if (item.product_image) imgBuf = await fetchImageBuffer(item.product_image);
    if (imgBuf) {
      try {
        doc.save();
        doc.roundedRect(innerX, rowTop, imgSize, imgSize, 8).clip();
        doc.image(imgBuf, innerX, rowTop, { width: imgSize, height: imgSize, fit: [imgSize, imgSize] });
        doc.restore();
      } catch (e) {
        doc.roundedRect(innerX, rowTop, imgSize, imgSize, 8).fillColor('#F1EFE8').fill();
      }
    } else {
      doc.roundedRect(innerX, rowTop, imgSize, imgSize, 8).fillColor('#F1EFE8').fill();
    }

    const textX = innerX + imgSize + 12;
    const textW = innerW - imgSize - 12 - 80;

    doc.font('Helvetica').fontSize(10.5).fillColor(INK)
      .text(item.product_name, textX, rowTop, { width: textW });

    const hasDiscount = item.discount && item.discount > 0.01;
    const unitOriginal = item.selling_price;
    let lineY = rowTop + 14;

    if (hasDiscount) {
      const unitDiscounted = unitOriginal - (item.discount / item.quantity);
      const origStr = `Rs.${unitOriginal.toFixed(0)}`;
      doc.font('Helvetica').fontSize(9).fillColor(INK_MUTED).text(origStr, textX, lineY, { continued: true });
      const strikeW = doc.widthOfString(origStr);
      doc.moveTo(textX, lineY + 4.5).lineTo(textX + strikeW, lineY + 4.5).strokeColor(INK_MUTED).lineWidth(0.6).stroke();
      doc.fillColor(GREEN_TEXT).text(`  Rs.${unitDiscounted.toFixed(0)} \u00b7 ${item.quantity} units`, { continued: false });
      lineY += 13;
      const pct = Math.round((item.discount / (unitOriginal * item.quantity)) * 100);
      doc.font('Helvetica').fontSize(8.5).fillColor(GREEN_TEXT)
        .text(`${pct}% off \u00b7 -Rs.${item.discount.toFixed(0)}`, textX, lineY);
    } else {
      doc.font('Helvetica').fontSize(9).fillColor(INK_MUTED)
        .text(`Rs.${unitOriginal.toFixed(0)} \u00b7 ${item.quantity} units`, textX, lineY);
    }

    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK)
      .text(`Rs.${item.total_amount.toFixed(0)}`, innerX + innerW - 80, rowTop + 2, { width: 80, align: 'right' });

    const rowH = hasDiscount ? 48 : 34;
    y = rowTop + rowH;
    drawDashedDivider(doc, innerX, innerX + innerW, y);
    y += 12;
  }

  y += 4;
  doc.font('Helvetica').fontSize(10).fillColor(INK)
    .text('Thank you for shopping with us!', innerX, y, { width: innerW, align: 'center' });
  y += 15;
  doc.font('Helvetica').fontSize(9).fillColor(INK_SOFT)
    .text('Visit again', innerX, y, { width: innerW, align: 'center' });
  y += 18;

  doc.moveTo(innerX, y).lineTo(innerX + innerW, y).strokeColor(BORDER).lineWidth(1).stroke();
  y += 10;
  doc.font('Helvetica').fontSize(8.5).fillColor(INK_SOFT)
    .text(shopAddress || '', innerX, y, { width: innerW, align: 'center' });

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

  const sendSmtpEmail = new SibApiV3Sdk.SendSmtpEmail();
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
