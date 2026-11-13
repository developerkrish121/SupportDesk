import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createToken,
  hashPassword,
  hashToken,
  normalizeEmail,
  tokensMatch,
  verifyPassword,
} from "./security.js";

describe("security utilities", () => {
  it("hashes passwords with Argon2id and verifies only the original password", async () => {
    const hash = await hashPassword("StrongPassword123");
    assert.match(hash, /^\$argon2id\$/);
    assert.equal(await verifyPassword(hash, "StrongPassword123"), true);
    assert.equal(await verifyPassword(hash, "WrongPassword123"), false);
  });

  it("creates opaque tokens and compares keyed hashes", () => {
    const token = createToken();
    const another = createToken();
    const secret = "a-secure-test-secret-with-32-characters";
    const hash = hashToken(token, secret);
    assert.notEqual(token, another);
    assert.equal(tokensMatch(token, hash, secret), true);
    assert.equal(tokensMatch(another, hash, secret), false);
  });

  it("normalizes email identity consistently", () => {
    assert.equal(normalizeEmail("  User@Example.COM "), "user@example.com");
  });
});
