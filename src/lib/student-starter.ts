// The password of every student who has not chosen their own yet, and what an admin reset puts back.
// Students must replace it at first sign-in and may never choose it as their personal password.
// Server only: do not import this into a client component.
export const DEFAULT_STUDENT_PASSWORD = "Welcome@123";
export function isStarter(value: unknown) {
  return value === DEFAULT_STUDENT_PASSWORD;
}
