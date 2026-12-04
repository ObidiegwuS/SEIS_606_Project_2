import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Sends mail via Brevo's HTTPS API when BREVO_API_KEY is set (needed on hosts that
 * block outbound SMTP ports, such as Render's free tier), otherwise via SMTP settings
 * from the environment (see .env.example).
 * If neither is set outside production, the message is printed to the
 * server console instead so the link can be opened during local development.
 * The account stays unverified until that link is actually used.
 */

let transporter: Transporter | undefined;

function getTransporter(): Transporter | null {
  if (!process.env.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

type Message = { subject: string; text: string; html: string };

/** Parses MAIL_FROM / SMTP_FROM, e.g. `GuessMoji <you@example.com>` or a bare address. */
export function parseSender(from: string): { email: string; name?: string } {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return m[1] ? { name: m[1], email: m[2].trim() } : { email: m[2].trim() };
  return { email: from.trim() };
}

async function sendWithBrevo(apiKey: string, to: string, { subject, text, html }: Message): Promise<void> {
  const from = process.env.MAIL_FROM || process.env.SMTP_FROM;
  if (!from) throw new Error("MAIL_FROM is not configured (needed with BREVO_API_KEY)");
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: parseSender(from), to: [{ email: to }], subject, htmlContent: html, textContent: text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    // Brevo's error body holds a code and message only, never the key.
    throw new Error(`Brevo rejected the email (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }
}

async function send(to: string, message: Message): Promise<void> {
  if (process.env.BREVO_API_KEY) return sendWithBrevo(process.env.BREVO_API_KEY, to, message);
  const { subject, text, html } = message;
  const t = getTransporter();
  if (!t) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Email is not configured (set BREVO_API_KEY or SMTP_HOST)");
    }
    const link = text.match(/https?:\/\/\S+/)?.[0] ?? "";
    console.info(`\n[dev mail] To: ${to}\n[dev mail] Subject: ${subject}\n[dev mail] ${link}\n`);
    return;
  }
  await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text, html });
}

export function sendVerificationEmail(to: string, verifyUrl: string): Promise<void> {
  return send(to, {
    subject: "Verify your GuessMoji email",
    text: [
      "Welcome to GuessMoji!",
      "",
      "Confirm your email address by opening this link (it expires in 24 hours):",
      verifyUrl,
      "",
      "If you didn't create this account, you can ignore this email.",
    ].join("\n"),
    html: `<p>Welcome to GuessMoji! 🎬🌍</p>
<p>Confirm your email address by clicking the link below. It expires in 24 hours.</p>
<p><a href="${verifyUrl}">Verify my email</a></p>
<p>If you didn't create this account, you can ignore this email.</p>`,
  });
}

export function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  return send(to, {
    subject: "Reset your GuessMoji password",
    text: [
      "We received a request to reset your GuessMoji password.",
      "",
      "Choose a new password by opening this link (it expires in 1 hour):",
      resetUrl,
      "",
      "If you didn't ask for this, you can ignore this email. Your password won't change.",
    ].join("\n"),
    html: `<p>We received a request to reset your GuessMoji password.</p>
<p><a href="${resetUrl}">Choose a new password</a> (this link expires in 1 hour).</p>
<p>If you didn't ask for this, you can ignore this email. Your password won't change.</p>`,
  });
}
