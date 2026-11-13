import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import argon2 from "argon2";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const createToken = () => randomBytes(32).toString("base64url");

export function hashToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("hex");
}

export function tokensMatch(
  token: string,
  expectedHash: string,
  secret: string,
): boolean {
  const actual = Buffer.from(hashToken(token, secret));
  const expected = Buffer.from(expectedHash);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const hashPassword = (password: string) =>
  argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
export const verifyPassword = (hash: string, password: string) =>
  argon2.verify(hash, password);
