import { createHash } from "node:crypto";
// This public onboarding phrase selects an email challenge. It is never a login credential.
export function isStarter(value: unknown) {
  return (
    typeof value === "string" &&
    value.length <= 128 &&
    createHash("sha256").update(value).digest("hex") ===
      "c75f28325cfa028ea13872f977a29e0e87c99a4f390fe260f24d7e1f05fb8d75"
  );
}
