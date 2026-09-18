// utils/customerMailer.js
// Sends plain marketing / reminder emails to customers via Brevo (HTTPS API).
// Separate from mailer.js (which builds & sends PDF invoices) so invoice
// logic is untouched. Attachments here are NOT saved anywhere — they are
// only attached to the outgoing email, exactly as the user requested.

const brevo = require('@getbrevo/brevo');
const pool = require('../../db/pool');

const brevoClient = new brevo.TransactionalEmailsApi();
brevoClient.authentications.apiKey.apiKey = process.env.BREVO_API_KEY;

const SENDER_EMAIL = 'jeevan2004dj@gmail.com';

async function getShopName(shopId) {
  try {
    const [rows] = await pool.query(
      'SELECT shop_name FROM shop_info WHERE shop_id = ? LIMIT 1',
      [shopId]
    );
    return rows.length > 0 && rows[0].shop_name ? rows[0].shop_name : 'Your Shop';
  } catch (e) {
    console.error('Failed to fetch shop_info for customer email:', e);
    return 'Your Shop';
  }
}

/**
 * Send a single email to a customer.
 * @param {string} toEmail
 * @param {{subject: string, message: string, attachment?: {name: string, content: string}}} data
 * @param {string} shopId
 */
async function sendCustomerEmail(toEmail, { subject, message, attachment }, shopId) {
  if (!process.env.BREVO_API_KEY) {
    throw new Error('BREVO_API_KEY is missing/empty in env vars');
  }
  if (!toEmail) {
    throw new Error('No recipient email provided');
  }

  const shopName = await getShopName(shopId);
  const htmlMessage = String(message || '').replace(/\n/g, '<br>');

  const sendSmtpEmail = new brevo.SendSmtpEmail();
  sendSmtpEmail.sender = { name: shopName, email: SENDER_EMAIL };
  sendSmtpEmail.to = [{ email: toEmail }];
  sendSmtpEmail.subject = subject;
  sendSmtpEmail.htmlContent = `<div style="font-family:sans-serif;font-size:14px;color:#1A1D24;line-height:1.6;">${htmlMessage}</div>`;

  if (attachment && attachment.name && attachment.content) {
    sendSmtpEmail.attachment = [
      { name: attachment.name, content: attachment.content }
    ];
  }

  const result = await brevoClient.sendTransacEmail(sendSmtpEmail);
  console.log(`Customer email sent -> ${toEmail}, id: ${result.messageId}`);
  return result;
}

module.exports = { sendCustomerEmail };
