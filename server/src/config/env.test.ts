import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnvironment } from "./env.js";

const validEnvironment = {
  NODE_ENV: "test",
  PORT: "4000",
  MONGODB_URI:
    "mongodb+srv://user:password@example.mongodb.net/supportdesk-test",
  APP_ORIGIN: "http://localhost:5173",
  API_ORIGIN: "http://localhost:4000",
};

describe("environment validation", () => {
  it("parses a complete environment", () => {
    assert.equal(parseEnvironment(validEnvironment).PORT, 4000);
  });

  it("explains missing and invalid values", () => {
    assert.throws(
      () =>
        parseEnvironment({
          ...validEnvironment,
          MONGODB_URI: "",
          APP_ORIGIN: "localhost",
        }),
      /MONGODB_URI is required.*APP_ORIGIN must be a valid URL/,
    );
  });

  it("requires secrets and email delivery configuration in production", () => {
    assert.throws(
      () => parseEnvironment({ ...validEnvironment, NODE_ENV: "production" }),
      /SESSION_SECRET.*TRUST_PROXY_HOPS.*Email provider configuration/,
    );
  });

  it("requires complete private storage configuration when Cloudinary is enabled", () => {
    assert.throws(
      () =>
        parseEnvironment({
          ...validEnvironment,
          ATTACHMENT_STORAGE_PROVIDER: "cloudinary",
        }),
      /CLOUDINARY_CLOUD_NAME is required for Cloudinary storage/,
    );
  });
});
