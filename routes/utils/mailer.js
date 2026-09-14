// utils/mailer.js
// Sends emails using Resend API (HTTPS-based, works on Render)

const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);

async function sendInvoiceEmail(toEmail, invoiceNo, itemsHtml, grandTotal) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY is missing/empty in env vars');
  }
  if (!toEmail) {
    throw new Error('No recipient email provided');
  }

  const { data, error } = await resend.emails.send({
    from: 'onboarding@resend.dev',
    to: toEmail,
    subject: `Invoice ${invoiceNo} - Devi Paper Plates`,
    html: `
      <h2>Thank you for shopping with us!</h2>
      <p>Invoice: ${invoiceNo}</p>
      ${itemsHtml}
      <h3>Grand Total: ₹${grandTotal}</h3>
    `
  });

  if (error) {
    throw new Error(error.message || 'Resend send failed');
  }

  console.log(`📧 Email sent for ${invoiceNo} -> ${toEmail}, id: ${data.id}`);
  return data;
}

module.exports = { sendInvoiceEmail };
