import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testMatch: "admin.spec.ts",
  fullyParallel: false,
  workers: 1,
  projects: [
    {
      name: "chromium-edge",
      use: { channel: "msedge" },
    },
  ],
});
