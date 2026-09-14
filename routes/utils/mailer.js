// utils/mailer.js
// Sends emails using Gmail app password (Feature 2)

const nodemailer = require('nodemailer');

// Google shows app passwords as "abcd efgh ijkl mnop" (with spaces).
// If that was pasted as-is into the env var, Gmail auth silently fails.
// Stripping spaces here fixes that without needing to touch Render env vars.
const gmailUser = (process.env.GMAIL_USER || '').trim();
const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,        // STARTTLS — more reliable than port 465 on Render
  auth: {
    user: gmailUser,
    pass: gmailPass
  },
  connectionTimeout: 10000,  // fail fast instead of hanging
  greetingTimeout: 10000,
  socketTimeout: 10000
});

// Verify the connection once at startup so any auth problem shows up
// clearly in Render logs immediately, instead of only failing silently
// during a real checkout later.
transporter.verify((err, success) => {
  if (err) {
    console.error('❌ Gmail transporter verify FAILED:', err.message);
  } else {
    console.log('✅ Gmail transporter verified OK, ready to send from', gmailUser);
  }
});

async function sendInvoiceEmail(toEmail, invoiceNo, itemsHtml, grandTotal) {
  if (!gmailUser || !gmailPass) {
    throw new Error('GMAIL_USER or GMAIL_APP_PASSWORD is missing/empty in env vars');
  }
  if (!toEmail) {
    throw new Error('No recipient email provided');
  }

  const mailOptions = {
    from: `"Devi Paper Plates" <${gmailUser}>`,
    to: toEmail,
    subject: `Invoice ${invoiceNo} - Devi Paper Plates`,
    html: `
      <h2>Thank you for shopping with us!</h2>
      <p>Invoice: ${invoiceNo}</p>
      ${itemsHtml}
      <h3>Grand Total: ₹${grandTotal}</h3>
    `
  };

  const info = await transporter.sendMail(mailOptions);
  console.log(`📧 Email sent for ${invoiceNo} -> ${toEmail}, messageId: ${info.messageId}`);
  return info;
}

module.exports = { sendInvoiceEmail };
