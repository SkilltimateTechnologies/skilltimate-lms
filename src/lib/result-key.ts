import { createHmac } from "node:crypto";
// A report selector, not a credential. Re-check ownership and eligibility on each request.
export function resultKey(sessionToken: string, id: string) {
  return createHmac("sha256", sessionToken)
    .update("result-pdf:" + id)
    .digest("base64url");
}
