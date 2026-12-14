import { AuthError } from "@/lib/session";
export function mailReady() {
  return !!(
    process.env.ZAVUDEV_API_KEY &&
    process.env.ZAVU_EMAIL_FROM &&
    process.env.BETTER_AUTH_SECRET
  );
}
export async function sendSetupCode(
  to: string,
  code: string,
  purpose: "setup" | "first" | "recovery",
) {
  const key = process.env.ZAVUDEV_API_KEY;
  const from = process.env.ZAVU_EMAIL_FROM;
  if (
    !key ||
    !from ||
    !/^\S+@[^@\s]+\.[^@\s]+$/.test(from) ||
    !/^\S+@[^@\s]+\.[^@\s]+$/.test(to)
  )
    throw new AuthError(
      "Email verification is unavailable. Contact your administrator.",
      503,
    );
  try {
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
        subject:
          purpose === "recovery"
            ? "Reset your Skilltimate password"
            : "Your Skilltimate sign-in code",
        text: `Your Skilltimate Learn verification code is ${code}.\n\nEnter this code on the ${purpose === "recovery" ? "password reset" : "password setup"} screen within 10 minutes. Never share it, even with someone claiming to be from Skilltimate.\n\nIf you did not request this code, contact your course administrator.`,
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
  } catch {
    throw new AuthError(
      "We couldn’t send the code. Try again in a minute or contact your administrator.",
      503,
    );
  }
}
