// utils/mailer.js
// Sends emails using Gmail app password (Feature 2)

const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD
  }
});

async function sendInvoiceEmail(toEmail, invoiceNo, itemsHtml, grandTotal) {
  const mailOptions = {
    from: `"Devi Paper Plates" <${process.env.GMAIL_USER}>`,
    to: toEmail,
    subject: `Invoice ${invoiceNo} - Devi Paper Plates`,
    html: `
      <h2>Thank you for shopping with us!</h2>
      <p>Invoice: ${invoiceNo}</p>
      ${itemsHtml}
      <h3>Grand Total: ₹${grandTotal}</h3>
    `
  };

  await transporter.sendMail(mailOptions);
}

module.exports = { sendInvoiceEmail };
