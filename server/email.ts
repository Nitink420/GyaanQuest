import crypto from 'crypto';
import nodemailer, { type Transporter } from 'nodemailer';

export type EmailOtpPurpose = 'login' | 'signup' | 'reset_password';

export interface EmailDeliveryCapabilities {
  smtpConfigured: boolean;
  resendConfigured: boolean;
  directEmailConfigured: boolean;
  provider: 'smtp' | 'resend' | 'none';
}

function getSmtpConfig() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465) || 465;
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  const from = (process.env.EMAIL_FROM || (user ? `GyaanQuest <${user}>` : '')).trim();
  const configured = Boolean(host && user && pass);
  return { configured, host, port, secure, user, pass, from };
}

function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || 'GyaanQuest <onboarding@resend.dev>').trim();
  const configured = apiKey.length > 10;
  return { configured, apiKey, from };
}

export function getEmailDeliveryCapabilities(): EmailDeliveryCapabilities {
  const smtp = getSmtpConfig();
  if (smtp.configured) {
    return {
      smtpConfigured: true,
      resendConfigured: getResendConfig().configured,
      directEmailConfigured: true,
      provider: 'smtp',
    };
  }
  const resend = getResendConfig();
  if (resend.configured) {
    return {
      smtpConfigured: false,
      resendConfigured: true,
      directEmailConfigured: true,
      provider: 'resend',
    };
  }
  return {
    smtpConfigured: false,
    resendConfigured: false,
    directEmailConfigured: false,
    provider: 'none',
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOtpEmailContent(params: {
  otp: string;
  purpose: EmailOtpPurpose;
  recipientName?: string;
  language?: 'en' | 'hi';
}): { subject: string; text: string; html: string } {
  const greetingName = params.recipientName?.trim() ? escapeHtml(params.recipientName.trim()) : 'Explorer';
  const safeOtp = escapeHtml(params.otp);

  const metaByPurpose: Record<
    EmailOtpPurpose,
    { subject: string; badge: string; title: string; subtitle: string; subtitleHi: string }
  > = {
    signup: {
      subject: `${params.otp} is your GyaanQuest account verification code`,
      badge: 'ACCOUNT VERIFICATION',
      title: 'Verify your email to start learning',
      subtitle: 'Use this one-time verification code to complete your GyaanQuest registration.',
      subtitleHi: 'अपना ज्ञानक्वेस्ट खाता बनाने की पुष्टि करने के लिए इस 6-अंकों के कोड का उपयोग करें।',
    },
    reset_password: {
      subject: `${params.otp} is your GyaanQuest password reset code`,
      badge: 'PASSWORD RESET',
      title: 'Reset your GyaanQuest password',
      subtitle: 'We received a request to reset your password. Enter this code to set a new password.',
      subtitleHi: 'पासवर्ड रीसेट करने के लिए नीचे दिया गया 6-अंकों का OTP दर्ज करें।',
    },
    login: {
      subject: `${params.otp} is your GyaanQuest sign-in code`,
      badge: 'SECURE SIGN-IN',
      title: 'Your one-time sign-in code',
      subtitle: 'Enter this verification code in GyaanQuest to sign in safely without a password.',
      subtitleHi: 'ज्ञानक्वेस्ट में सुरक्षित लॉग इन करने के लिए यह 6-अंकों का कोड दर्ज करें।',
    },
  };

  const meta = metaByPurpose[params.purpose];

  const text = [
    `Namaste ${params.recipientName?.trim() || 'Explorer'},`,
    '',
    meta.title,
    meta.subtitle,
    '',
    `Verification Code: ${params.otp}`,
    'This code expires in 10 minutes and can only be used once.',
    '',
    'If you did not request this code, you can safely ignore this email. Never share your OTP with anyone.',
    '',
    'GyaanQuest — Learn • Play • Grow',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(meta.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAFAF7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#20243A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;background-color:#FAFAF7;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#FFFFFF;border-radius:24px;border:1px solid #E6E7EE;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px;background-color:#5146E5;color:#FFFFFF;">
              <div style="font-size:22px;font-weight:800;letter-spacing:-0.4px;">GyaanQuest</div>
              <div style="font-size:12px;color:#E0DEFF;margin-top:4px;">Learn • Play • Grow</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <div style="display:inline-block;padding:4px 10px;border-radius:8px;background-color:#F1EFFD;color:#5146E5;font-size:11px;font-weight:700;letter-spacing:0.6px;margin-bottom:14px;">
                ${escapeHtml(meta.badge)}
              </div>
              <h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:800;color:#20243A;">
                ${escapeHtml(meta.title)}
              </h1>
              <p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#4B5066;">
                Namaste <strong>${greetingName}</strong>,
              </p>
              <p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#4B5066;">
                ${escapeHtml(meta.subtitle)}
              </p>
              <p style="margin:0 0 24px;font-size:13px;line-height:1.6;color:#777B8C;">
                ${escapeHtml(meta.subtitleHi)}
              </p>

              <div style="background-color:#FAFAF7;border:2px dashed #5146E5;border-radius:16px;padding:22px 16px;text-align:center;margin-bottom:24px;">
                <div style="font-size:11px;font-weight:700;color:#777B8C;letter-spacing:1px;text-transform:uppercase;margin-bottom:8px;">
                  6-Digit Verification Code
                </div>
                <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#20243A;">
                  ${safeOtp}
                </div>
                <div style="font-size:12px;color:#777B8C;margin-top:10px;">
                  Valid for <strong>10 minutes</strong> · Single-use code
                </div>
              </div>

              <div style="border-top:1px solid #ECECF2;padding-top:18px;font-size:12px;line-height:1.6;color:#777B8C;">
                <strong style="color:#20243A;">Security notice:</strong> Never share this OTP with anyone. If you did not request this email, no action is needed and your account remains safe.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject: meta.subject, text, html };
}

let cachedTransporterKey = '';
let cachedTransporter: Transporter | null = null;

function getSmtpTransporter() {
  const cfg = getSmtpConfig();
  if (!cfg.configured) return null;
  const keyHash = crypto
    .createHash('sha256')
    .update(`${cfg.host}|${cfg.port}|${cfg.secure}|${cfg.user}|${cfg.pass}`)
    .digest('hex');

  if (!cachedTransporter || cachedTransporterKey !== keyHash) {
    cachedTransporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 12000,
    });
    cachedTransporterKey = keyHash;
  }
  return { transporter: cachedTransporter, from: cfg.from };
}

export async function sendTransactionalOtpEmail(params: {
  to: string;
  otp: string;
  purpose: EmailOtpPurpose;
  recipientName?: string;
  language?: 'en' | 'hi';
}): Promise<{ ok: true; provider: 'smtp' | 'resend' } | { ok: false; error: string }> {
  const content = buildOtpEmailContent({
    otp: params.otp,
    purpose: params.purpose,
    recipientName: params.recipientName,
    language: params.language,
  });

  const smtp = getSmtpTransporter();
  if (smtp) {
    try {
      await smtp.transporter.sendMail({
        from: smtp.from,
        to: params.to,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
      return { ok: true, provider: 'smtp' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed.';
      return { ok: false, error: `Unable to send email via SMTP: ${msg}` };
    }
  }

  const resend = getResendConfig();
  if (resend.configured) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resend.apiKey}`,
        },
        body: JSON.stringify({
          from: resend.from,
          to: [params.to],
          subject: content.subject,
          text: content.text,
          html: content.html,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { ok: false, error: `Resend email error (${res.status}): ${body || res.statusText}` };
      }
      return { ok: true, provider: 'resend' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Resend request failed.';
      return { ok: false, error: `Unable to send email via Resend: ${msg}` };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, error: 'No direct email provider is configured.' };
}
