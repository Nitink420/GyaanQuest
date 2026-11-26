from __future__ import annotations

import html
import logging
import os
import smtplib
from dataclasses import dataclass
from email.header import Header
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Literal

logger = logging.getLogger("gyaanquest.email")

EmailOtpPurpose = Literal["login", "signup", "reset_password"]


@dataclass
class SmtpConfig:
    configured: bool
    host: str
    port: int
    user: str
    password: str
    from_email: str
    from_name: str
    use_ssl: bool
    use_starttls: bool


def get_smtp_config() -> SmtpConfig:
    user = (os.getenv("SMTP_USER") or "").strip()
    password = (os.getenv("SMTP_PASS") or "").strip()
    host = (os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()
    port_str = (os.getenv("SMTP_PORT") or "465").strip()

    try:
        port = int(port_str)
    except ValueError:
        port = 465

    # Determine SSL vs STARTTLS based on port or explicit flag
    smtp_secure = os.getenv("SMTP_SECURE")
    if smtp_secure is not None:
        use_ssl = smtp_secure.lower() in {"true", "1", "yes"}
        use_starttls = not use_ssl
    else:
        use_ssl = port == 465
        use_starttls = port == 587

    from_email = (os.getenv("EMAIL_FROM") or user).strip()
    from_name = (os.getenv("EMAIL_FROM_NAME") or "GyaanQuest").strip()

    configured = bool(host and user and password and from_email)
    return SmtpConfig(
        configured=configured,
        host=host,
        port=port,
        user=user,
        password=password,
        from_email=from_email,
        from_name=from_name,
        use_ssl=use_ssl,
        use_starttls=use_starttls,
    )


def build_otp_email_content(
    otp: str,
    purpose: EmailOtpPurpose,
    recipient_name: str | None = None,
    language: str = "en",
) -> tuple[str, str, str]:
    """
    Returns (subject, text_content, html_content) with GyaanQuest branding.
    """
    greeting_name = recipient_name.strip() if recipient_name and recipient_name.strip() else "Explorer"
    safe_greeting = html.escape(greeting_name)
    safe_otp = html.escape(otp.strip())

    meta_by_purpose = {
        "signup": {
            "subject": f"{safe_otp} is your GyaanQuest account verification code",
            "badge": "ACCOUNT VERIFICATION",
            "title": "Verify your email to start learning",
            "subtitle": "Use this one-time verification code to complete your GyaanQuest registration.",
            "subtitle_hi": "अपना ज्ञानक्वेस्ट खाता बनाने की पुष्टि करने के लिए इस 6-अंकों के कोड का उपयोग करें।",
        },
        "reset_password": {
            "subject": f"{safe_otp} is your GyaanQuest password reset code",
            "badge": "PASSWORD RESET",
            "title": "Reset your GyaanQuest password",
            "subtitle": "We received a request to reset your password. Enter this code to set a new password.",
            "subtitle_hi": "पासवर्ड रीसेट करने के लिए नीचे दिया गया 6-अंकों का OTP दर्ज करें।",
        },
        "login": {
            "subject": f"{safe_otp} is your GyaanQuest sign-in code",
            "badge": "SECURE SIGN-IN",
            "title": "Your one-time sign-in code",
            "subtitle": "Enter this verification code in GyaanQuest to sign in safely without a password.",
            "subtitle_hi": "ज्ञानक्वेस्ट में सुरक्षित लॉग इन करने के लिए यह 6-अंकों का कोड दर्ज करें।",
        },
    }

    meta = meta_by_purpose.get(purpose, meta_by_purpose["login"])
    subject = meta["subject"]

    text_content = (
        f"Namaste {greeting_name},\n\n"
        f"{meta['title']}\n"
        f"{meta['subtitle']}\n\n"
        f"Verification Code: {safe_otp}\n"
        f"This code expires in 5 minutes and can only be used once.\n\n"
        f"Security Notice: Never share this code with anyone. If you did not request this code, you can safely ignore this email.\n\n"
        f"GyaanQuest — Learn • Play • Grow\n"
    )

    html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAFAF7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#20243A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;background-color:#FAFAF7;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#FFFFFF;border-radius:24px;border:1px solid #E6E7EE;overflow:hidden;box-shadow:0 4px 16px rgba(32,36,58,0.04);">
          <tr>
            <td style="padding:28px 32px;background:linear-gradient(135deg, #5146E5 0%, #4338CA 100%);color:#FFFFFF;">
              <div style="font-size:24px;font-weight:800;letter-spacing:-0.4px;">GyaanQuest</div>
              <div style="font-size:12px;color:#E0DEFF;margin-top:4px;font-weight:500;">Learn • Play • Grow · Classes 6–10</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <div style="display:inline-block;padding:5px 12px;border-radius:8px;background-color:#F1EFFD;color:#5146E5;font-size:11px;font-weight:700;letter-spacing:0.8px;margin-bottom:16px;">
                {html.escape(meta["badge"])}
              </div>
              <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:800;color:#20243A;">
                {html.escape(meta["title"])}
              </h1>
              <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#4B5066;">
                Namaste <strong>{safe_greeting}</strong>,
              </p>
              <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#4B5066;">
                {html.escape(meta["subtitle"])}
              </p>
              <p style="margin:0 0 24px;font-size:13px;line-height:1.6;color:#777B8C;">
                {html.escape(meta["subtitle_hi"])}
              </p>

              <div style="background-color:#FAFAF7;border:2px dashed #5146E5;border-radius:18px;padding:24px 16px;text-align:center;margin-bottom:24px;">
                <div style="font-size:11px;font-weight:700;color:#777B8C;letter-spacing:1px;text-transform:uppercase;margin-bottom:10px;">
                  6-Digit Verification Code
                </div>
                <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:36px;font-weight:800;letter-spacing:10px;color:#20243A;">
                  {safe_otp}
                </div>
                <div style="font-size:12px;color:#777B8C;margin-top:12px;">
                  Expires in <strong style="color:#5146E5;">5 minutes</strong> · Single-use only
                </div>
              </div>

              <div style="border-top:1px solid #ECECF2;padding-top:18px;font-size:12px;line-height:1.6;color:#777B8C;">
                <strong style="color:#20243A;">Security notice:</strong> Never share this OTP with anyone. GyaanQuest instructors will never ask for your code. If you did not request this email, please disregard it.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    return subject, text_content, html_content


def send_otp_email(
    to_email: str,
    otp: str,
    purpose: EmailOtpPurpose = "login",
    recipient_name: str | None = None,
    language: str = "en",
) -> tuple[bool, str]:
    """
    Sends an OTP email via Gmail SMTP or configured SMTP server.
    Returns (success, message_or_error).
    Safe logging: Never logs OTP code or passwords.
    """
    cfg = get_smtp_config()
    if not cfg.configured:
        logger.warning("SMTP is not configured. Email to %s skipped.", to_email)
        return False, "SMTP email delivery is not configured on the server."

    subject, text_content, html_content = build_otp_email_content(
        otp=otp,
        purpose=purpose,
        recipient_name=recipient_name,
        language=language,
    )

    msg = MIMEMultipart("alternative")
    sender_header = str(Header(cfg.from_name, "utf-8"))
    msg["From"] = f"{sender_header} <{cfg.from_email}>"
    msg["To"] = to_email
    msg["Subject"] = Header(subject, "utf-8")

    part1 = MIMEText(text_content, "plain", "utf-8")
    part2 = MIMEText(html_content, "html", "utf-8")
    msg.attach(part1)
    msg.attach(part2)

    try:
        if cfg.use_ssl:
            server: smtplib.SMTP = smtplib.SMTP_SSL(cfg.host, cfg.port, timeout=12)
        else:
            server = smtplib.SMTP(cfg.host, cfg.port, timeout=12)
            server.ehlo()
            if cfg.use_starttls:
                server.starttls()
                server.ehlo()

        with server:
            server.login(cfg.user, cfg.password)
            server.sendmail(cfg.from_email, [to_email], msg.as_string())

        logger.info("Email OTP successfully delivered to %s for purpose %s", to_email, purpose)
        return True, "Email sent successfully."
    except smtplib.SMTPAuthenticationError:
        logger.error("SMTP Authentication Error when sending to %s", to_email)
        return False, "SMTP authentication failed. Check your Gmail App Password."
    except smtplib.SMTPConnectError:
        logger.error("SMTP Connection Error to %s:%s", cfg.host, cfg.port)
        return False, f"Could not connect to SMTP server at {cfg.host}:{cfg.port}."
    except TimeoutError:
        logger.error("SMTP connection timed out connecting to %s:%s", cfg.host, cfg.port)
        return False, "SMTP connection timed out."
    except Exception as exc:
        logger.error("SMTP error sending email to %s: %s", to_email, type(exc).__name__)
        return False, f"Failed to send email: {type(exc).__name__}"
