import { createHash } from "node:crypto";
// Only the numbered demo cohort may present this temporary phrase.
// Better Auth must still verify the actual stored credential.
export function isStarter(value: unknown) {
  return (
    typeof value === "string" &&
    value.length <= 128 &&
    createHash("sha256").update(value).digest("hex") ===
      "c75f28325cfa028ea13872f977a29e0e87c99a4f390fe260f24d7e1f05fb8d75"
  );
}