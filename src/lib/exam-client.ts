import {
  createHmac,
  createPublicKey,
  timingSafeEqual,
  verify,
} from "node:crypto";

export const proofHeader = "x-skilltimate-exam";
export const bindingCookie = "skilltimate-exam";

// The desktop host holds an ephemeral RSA-2048 key outside the web renderer.
// This proves continuity of the signing client, not OS or binary attestation.
export function verifyClientProof(
  raw: string | null,
  method: string,
  path: string,
) {
  if (!raw || raw.length > 800) return null;
  const parts = raw.split(".");
  const [v, time, nonce, n, sig] = parts;
  if (
    parts.length !== 5 ||
    v !== "v1" ||
    !/^\d{13}$/.test(time) ||
    Math.abs(Date.now() - Number(time)) > 60000 ||
    !/^[a-f0-9]{32}$/.test(nonce) ||
    !/^[\w-]{342}$/.test(n) ||
    !/^[\w-]{342}$/.test(sig)
  )
    return null;
  try {
    const key = createPublicKey({
      format: "jwk",
      key: { kty: "RSA", n, e: "AQAB" },
    });
    const message = ["skilltimate-exams-v1", method, path, time, nonce].join(
      "\n",
    );
    return key.asymmetricKeyDetails?.modulusLength === 2048 &&
      verify("sha256", Buffer.from(message), key, Buffer.from(sig, "base64url"))
      ? n
      : null;
  } catch {
    return null;
  }
}

export function clientBinding(token: string, n: string, secret: string) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["exam-client-v1", token, n]))
    .digest("hex");
}

export function examAccess(
  role: string | null | undefined,
  token: string,
  n: string | null,
  binding: string | undefined,
  secret: string | undefined,
) {
  if (
    n &&
    secret &&
    binding &&
    /^[a-f0-9]{64}$/.test(binding) &&
    timingSafeEqual(
      Buffer.from(binding),
      Buffer.from(clientBinding(token, n, secret)),
    )
  )
    return "desktop";
  return role === "admin" ? "preview" : "download";
}
