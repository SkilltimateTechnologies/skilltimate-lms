import { randomBytes } from "node:crypto";
import { mailReady } from "@/services/zavu";
import { route } from "../../_helpers";
import { auth } from "@/lib/auth";
import { AuthError } from "@/lib/session";
export const POST = route(
  async (_, body) => {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password =
      !body?.password && mailReady()
        ? randomBytes(24).toString("base64url")
        : body?.password;
    if (
      !name ||
      name.length > 96 ||
      !/^\S+@[^@\s]+\.[^@\s]+$/.test(email) ||
      email.length > 254
    )
      throw new AuthError(
        "Enter a student name and a valid email address.",
        400,
      );
    if (
      typeof password !== "string" ||
      password.trim().length < 15 ||
      password.length > 128
    )
      throw new AuthError("Use a password with 15 to 128 characters.", 400);
    // Use the server-configured student role. Never pass through client role or additional fields.
    try {
      const { user } = await auth.api.createUser({
        body: { name, email, password },
      });
      return { id: user.id };
    } catch {
      throw new AuthError(
        "Could not create this login. Check the email and whether the student already exists.",
        400,
      );
    }
  },
  { roles: ["admin"] },
);
