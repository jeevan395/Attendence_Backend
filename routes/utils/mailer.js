// utils/mailer.js
// Generates a PDF invoice and sends it via Resend (HTTPS-based, works on Render)

const { Resend } = require('resend');
const PDFDocument = require('pdfkit');
const pool = require('../../db/pool');

const resend = new Resend(process.env.RESEND_API_KEY);

function buildInvoicePDF({ invoiceNo, customerName, customerPhone, paymentMode, items, grandTotal }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.rect(40, 40, 515, 60).fill('#e8f7ee');
    doc.roundedRect(50, 50, 40, 40, 8).fill('#0f7c39');
    doc.fillColor('#fff').fontSize(16).text('DP', 60, 62);
    doc.fillColor('#0f7c39').fontSize(18).text('Devi Paper Plates', 100, 58);
    doc.fontSize(10).text(`Invoice #${invoiceNo}  ·  ${new Date().toLocaleString('en-IN')}`, 100, 82);
    // Customer
    doc.fillColor('#000').fontSize(11).text(`Customer: ${customerName || 'Walk-in customer'}`, 40, 120);
    doc.text(`Phone: ${customerPhone || '-'}`, 40, 136);
    doc.text(`Payment: ${paymentMode || '-'}`, 400, 120);

    // Items table
    let y = 165;
    doc.fontSize(11).fillColor('#000');
    doc.text('Item', 40, y).text('Qty', 300, y).text('Price', 350, y).text('Amount', 460, y);
    y += 18;
    doc.moveTo(40, y).lineTo(555, y).stroke();
    y += 8;

    items.forEach((item) => {
      const lineTotal = item.total_amount;
      doc.fontSize(10).text(item.product_name, 40, y, { width: 250 });
      doc.text(String(item.quantity), 300, y);
      doc.text(`Rs.${item.selling_price}`, 350, y);
      doc.text(`Rs.${lineTotal.toFixed(0)}`, 460, y);
      y += 20;
    });

    y += 10;
    doc.moveTo(40, y).lineTo(555, y).stroke();
    y += 15;

    // Grand total band
    doc.rect(40, y, 515, 40).fill('#0f2e1c');
    doc.fillColor('#fff').fontSize(14).text(`Grand Total: Rs.${grandTotal.toFixed(0)}`, 55, y + 12);

    y += 70;
    doc.fillColor('#666').fontSize(10).text('Thank you for shopping with us! Visit again.', 40, y, { align: 'center', width: 515 });

    doc.end();
  });
}

async function sendInvoiceEmail(toEmail, invoiceData, shopId) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY is missing/empty in env vars');
  }
  if (!toEmail) {
    throw new Error('No recipient email provided');
  }

  let shopName = 'Shop';
  try {
    const [rows] = await pool.query(
      'SELECT shop_name FROM shop_info WHERE shop_id = ? LIMIT 1',
      [shopId]
    );
    if (rows.length > 0 && rows[0].shop_name) {
      shopName = rows[0].shop_name;
    }
  } catch (err) {
    console.error('Failed to fetch shop_name for email:', err);
  }

  const pdfBuffer = await buildInvoicePDF(invoiceData);
  const pdfBase64 = pdfBuffer.toString('base64');

  const { data, error } = await resend.emails.send({
    from: `"${shopName}" <onboarding@resend.dev>`,
    to: toEmail,
    subject: `Invoice ${invoiceData.invoiceNo} - ${shopName}`,
    html: `<p><b>Invoice: ${invoiceData.invoiceNo}</b></p><p>Please find your invoice attached.</p><p>Thank you for shopping with us! Visit again!</p>`,
    attachments: [
      {
        filename: `${invoiceData.invoiceNo}.pdf`,
        content: pdfBase64
      }
    ]
  });

  if (error) {
    throw new Error(error.message || 'Resend send failed');
  }

  console.log(`📧 Email sent for ${invoiceData.invoiceNo} -> ${toEmail}, id: ${data.id}`);
  return data;
}

module.exports = { sendInvoiceEmail };
