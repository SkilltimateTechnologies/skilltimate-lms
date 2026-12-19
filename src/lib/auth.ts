import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { db, schema } from "@/db";
import { NOT_ELIGIBLE } from "@/lib/not-eligible";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  // The public route enforces 3 sign-ins per username per 10s before hashing.
  // Leave headroom for shared campus networks and the second login after setup.
  rateLimit: {
    customRules: {
      "/sign-in/email": { window: 10, max: 1500 },
      "/sign-out": { window: 10, max: 1500 },
      // The built-in limit is 3 per 10s per address, and a whole campus shares one address.
      "/change-password": { window: 10, max: 300 },
      "/get-session": { window: 10, max: 3000 },
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "student", input: false },
    },
  },
  plugins: [
    admin({
      defaultRole: "student",
      adminRoles: ["admin"],
      // Studio → People → Disable LMS sets the banned flag.
      bannedUserMessage: NOT_ELIGIBLE,
    }),
  ],
  session: { cookieCache: { enabled: false } },
  trustedOrigins: [process.env.BETTER_AUTH_URL || "http://localhost:3000"],
});

export type Session = typeof auth.$Infer.Session;
