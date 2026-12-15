import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  clientBinding,
  verifyClientProof,
  examAccess,
} from "../src/lib/exam-client";

const key = generateKeyPairSync("rsa", { modulusLength: 2048 });
const secret = randomBytes(32).toString("hex");
const token = randomBytes(32).toString("hex");
const target = "/api/attempts/a/submit";
const modulus = key.publicKey.export({ format: "jwk" }).n!;
function proof(path = target, time = Date.now(), method = "POST") {
  const nonce = randomBytes(16).toString("hex");
  const data = ["skilltimate-exams-v1", method, path, time, nonce].join("\n");
  const sig = sign("sha256", Buffer.from(data), key.privateKey).toString(
    "base64url",
  );
  return ["v1", time, nonce, modulus, sig].join(".");
}
test("Exam requests require fresh signatures for the correct method and attempt", () => {
  const signed = proof();
  assert.equal(verifyClientProof(signed, "POST", target), modulus);
  for (const value of [
    null,
    "Skilltimate Exams",
    signed.slice(0, -8),
    proof(target, Date.now() - 120_000),
    proof(target, Date.now() + 120_000),
    proof(target, Date.now(), "GET"),
    proof("/api/attempts/b/submit"),
    signed.replace(modulus, "A".repeat(342)),
    "x".repeat(20000),
  ])
    assert.equal(verifyClientProof(value, "POST", target), null);
});
test("Regular web sessions cannot become desktop sessions; a copied binding cannot move between users or keys", () => {
  const binding = clientBinding(token, modulus, secret);
  assert.equal(
    examAccess("student", token, modulus, binding, secret),
    "desktop",
  );
  for (const role of ["student", null, undefined, "instructor"]) {
    assert.equal(examAccess(role, token, null, undefined, secret), "download");
    assert.equal(
      examAccess(role, token, modulus, undefined, secret),
      "download",
    );
    assert.equal(examAccess(role, token, null, binding, secret), "download");
    assert.equal(
      examAccess(role, token + "x", modulus, binding, secret),
      "download",
    );
    assert.equal(
      examAccess(role, token, modulus + "x", binding, secret),
      "download",
    );
    assert.equal(
      examAccess(role, token, modulus, binding, undefined),
      "download",
    );
  }
  assert.equal(examAccess("admin", token, null, undefined, secret), "preview");
});
