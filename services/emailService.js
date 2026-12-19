// services/emailService.js
// All outbound email goes through Brevo (formerly Sendinblue).

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendEmail({ to, subject, html }) {
  const apiKey = process.env.SENDINBLUE_API_KEY;
  if (!apiKey) {
    // Dev-friendly: don't crash the flow when email isn't configured yet.
    console.warn('[email] SENDINBLUE_API_KEY not set - skipping email to', to?.email);
    return { skipped: true };
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify({
      sender: {
        name: process.env.EMAIL_FROM_NAME || 'BmiLink',
        email: process.env.EMAIL_FROM_ADDRESS || 'noreply@bmilink.com',
      },
      to: [{ email: to.email, name: to.name || 'Seller' }],
      subject,
      htmlContent: html,
    }),
  });

  if (!res.ok) {
    console.error('[email] Brevo error:', await res.text());
    const err = new Error('Failed to send email');
    err.status = 502;
    throw err;
  }
  return { ok: true };
}

function passwordResetEmail({ name, resetLink }) {
  const safeName = escapeHtml(name || 'there');
  return {
    subject: 'Reset your BmiLink password',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
        <div style="background:#fff;border-radius:12px;padding:32px;border:1px solid #e5e7eb">
          <div style="font-size:22px;font-weight:800;color:#00e27a;margin-bottom:4px">BmiLink</div>
          <p style="font-size:14px;color:#111827">Hi ${safeName},</p>
          <p style="font-size:14px;color:#374151;line-height:1.6">Click below to reset your password. The link expires in <strong>1 hour</strong>.</p>
          <a href="${escapeHtml(resetLink)}" style="display:inline-block;background:#00e27a;color:#000;font-weight:700;font-size:14px;padding:12px 28px;border-radius:8px;text-decoration:none;margin-bottom:24px">Reset Password</a>
          <p style="font-size:12px;color:#9ca3af">If you didn't request this, you can ignore this email.</p>
        </div>
      </div>`,
  };
}

module.exports = { sendEmail, passwordResetEmail };
