import { AuthError } from "@/lib/session";
const address = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function mailReady() {
  return !!(
    process.env.ZAVUDEV_API_KEY?.trim() &&
    address.test(process.env.ZAVU_EMAIL_FROM ?? "") &&
    process.env.BETTER_AUTH_SECRET
  );
}

const messages = {
  first: {
    subject: "Your Skilltimate verification code",
    title: "Verify your email",
    instruction:
      "Enter this code on Skilltimate Learn to verify your email and choose your password.",
    note: "If you didn’t start signing in, ignore this email.",
    color: "#e5dfff",
    friend: "pixel",
  },
  recovery: {
    subject: "Your Skilltimate password reset code",
    title: "Reset your password",
    instruction:
      "Enter this code on the password reset screen. Once we verify it, you can choose a new password.",
    note: "Didn’t request a reset? Ignore this email. Your password hasn’t changed.",
    color: "#def3ff",
    friend: "tempo",
  },
  setup: {
    subject: "Your Skilltimate code to set a new password",
    title: "Choose a new password",
    instruction:
      "Use this code to verify your email, then choose a personal password to replace your temporary one.",
    note: "If you didn’t start this step, contact your course administrator.",
    color: "#fff7ba",
    friend: "ace",
  },
};

function verificationEmail(
  purpose: keyof typeof messages,
  code: string,
  name: string,
) {
  const { subject, title, instruction, note, color, friend } =
    messages[purpose];
  const firstName = name.trim().split(/\s+/, 1)[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const safeGreeting = greeting
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const safety = `Never share your code. ${note}`;
  const site = "https://learn.skilltimate.com";
  return {
    subject,
    text: `${greeting}\n\n${instruction}\n\n${code} · Valid for 10 minutes · Use once\n\n${safety}`,
    htmlBody: `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f7f7fa;font:16px/1.5 Arial,sans-serif;color:#141416">
<table role="presentation" width="100%" align="center" cellspacing="0" cellpadding="0" style="max-width:550px;background:#fff"><tr><td style="padding:5%;overflow-wrap:anywhere">
<img src="${site}/brand/logo.png" alt="Skilltimate" width="135" style="vertical-align:middle"> &nbsp; | &nbsp; <b>Learn</b>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${color};border-radius:16px;margin-top:22px"><tr>
<td style="padding:18px 0 18px 6%;font:bold 24px/1.2 Arial,sans-serif">${title}</td>
<td width="34%" align="center" style="padding:12px 4% 12px 0"><img src="${site}/friends/${friend}.webp" alt="" width="118" style="max-width:100%;height:auto;display:block"></td>
</tr></table>
<p><b>${safeGreeting}</b></p><p>${instruction}</p>
<div style="background:#f6f6fa;border-radius:14px;text-align:center;padding:15px 0;font-size:14px"><strong style="font-size:32px;letter-spacing:4px">${code}</strong><br>Valid for <b>10 minutes</b> · Use once</div>
<p style="font-size:14px;color:#525362;border-top:1px solid #e5e5ec;padding-top:16px">${safety}</p>
<small>learn.skilltimate.com</small></td></tr></table></body></html>`,
  };
}

export async function sendSetupCode(
  to: string,
  code: string,
  purpose: keyof typeof messages,
  name: string,
) {
  if (!mailReady() || !address.test(to) || !/^\d{6}$/.test(code))
    throw new AuthError(
      "Email verification is unavailable. Contact your administrator.",
      503,
    );
  try {
    await deliverEmail(to, verificationEmail(purpose, code, name));
  } catch {
    throw new AuthError(
      "We couldn’t send the code. Try again in a minute or contact your administrator.",
      503,
    );
  }
}

export async function deliverEmail(
  to: string,
  content: { subject: string; text: string; htmlBody: string },
) {
  const key = process.env.ZAVUDEV_API_KEY;
  const from = process.env.ZAVU_EMAIL_FROM;
  if (!mailReady() || !address.test(to))
    throw Error("Invalid mail configuration");
  const res = await fetch("https://api.zavu.dev/v2/messages", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      channel: "email",
      from,
      to,
      ...content,
    }),
  });
  if (!res.ok) throw Error();
  const { message } = await res.json();
  if (
    !message?.id ||
    message.channel !== "email" ||
    !["queued", "sent", "delivered", "read"].includes(message.status)
  )
    throw Error();
}
