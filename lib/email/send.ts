import { Resend } from "resend";
import { APP_NAME } from "../config";
import { appUrl } from "../push/send";

export interface EmailContent {
  subject: string;
  lines: string[];
  path: string;
  button: string;
  /** Same key = Resend sends it only once, even if we ask twice. */
  key: string;
  attachment?: { filename: string; text: string };
}

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.REMINDER_EMAIL_TO);

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderEmail({ subject, lines, path, button }: Omit<EmailContent, "key" | "attachment">) {
  const url = `${appUrl()}${path}`;
  const html = `<!doctype html><html><body style="margin:0;background:#F5F7F6;padding:24px;font-family:-apple-system,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif;color:#14201C">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:28px">
<div style="width:36px;height:6px;border-radius:3px;background:#F5A524;margin-bottom:18px"></div>
<h1 style="font-size:22px;line-height:1.3;margin:0 0 12px">${escapeHtml(subject)}</h1>
${lines.map((l) => `<p style="font-size:16px;line-height:1.5;margin:0 0 8px;color:#55645E">${escapeHtml(l)}</p>`).join("\n")}
<a href="${escapeHtml(url)}" style="display:inline-block;margin-top:14px;background:#0B6E4F;color:#fff;text-decoration:none;font-size:16px;font-weight:600;padding:12px 20px;border-radius:12px">${escapeHtml(button)}</a>
</div></body></html>`;
  return { html, text: [subject, "", ...lines, "", `${button}: ${url}`].join("\n") };
}

/** Returns null when Resend accepted the email, or the reason it did not. */
export async function sendEmail(content: EmailContent): Promise<string | null> {
  if (!emailConfigured()) return "Email is not set up";
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
      {
        from: `${APP_NAME} <${process.env.EMAIL_FROM || "onboarding@resend.dev"}>`,
        to: process.env.REMINDER_EMAIL_TO!,
        subject: content.subject,
        ...renderEmail(content),
        ...(content.attachment && {
          attachments: [{ filename: content.attachment.filename, content: Buffer.from(content.attachment.text).toString("base64") }],
        }),
      },
      { idempotencyKey: content.key },
    );
    return error ? error.message : null;
  } catch (error) {
    return (error as Error).message;
  }
}
