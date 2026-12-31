const nodemailer = require('nodemailer');

function createTransporter() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

async function sendOrderConfirmationEmail(order) {
  const itemsRows = order.items
    .map(
      (i) =>
        `<tr>
          <td style="padding:8px 0; border-bottom:1px solid #eee;">${i.title} (${i.size}) &times; ${i.quantity}</td>
          <td style="padding:8px 0; border-bottom:1px solid #eee; text-align:right;">$${(i.price * i.quantity).toFixed(2)}</td>
        </tr>`
    )
    .join('');

  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; color: #111; background: #FAF9F6; padding: 32px; border: 1px solid #E6E2DA;">
      <h1 style="letter-spacing: 0.16em; font-weight: 500; margin-bottom: 4px;">VELORA</h1>
      <p style="color: #C5A059; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; margin-top: 0;">Order Confirmation</p>
      <p style="font-family: Arial, sans-serif; font-size: 14px; color: #444;">
        Dear ${order.customer.fullName},<br/><br/>
        Thank you for your order <strong>${order.id}</strong>. Our atelier team is preparing your pieces.
      </p>
      <table style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px; margin: 20px 0;">
        ${itemsRows}
        <tr>
          <td style="padding: 12px 0; font-weight: bold;">Total</td>
          <td style="padding: 12px 0; font-weight: bold; text-align: right;">$${Number(order.total).toFixed(2)}</td>
        </tr>
      </table>
      <p style="font-family: Arial, sans-serif; font-size: 12px; color: #777;">
        Payment Method: ${order.paymentMethod.toUpperCase()} &middot; Status: ${order.status}
      </p>
    </div>
  `;

  const transporter = createTransporter();
  if (!transporter) {
    console.log(`[Email Preview] SMTP not configured. Would send confirmation for ${order.id} to ${order.customer.email}`);
    return { sent: false, preview: true };
  }

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || '"VELORA Maison" <concierge@velora.com>',
      to: order.customer.email,
      subject: `VELORA Order Confirmed — ${order.id}`,
      html
    });
    return { sent: true };
  } catch (err) {
    console.error('Failed to send order email:', err.message);
    return { sent: false, error: err.message };
  }
}

module.exports = {
  sendOrderConfirmationEmail
};
