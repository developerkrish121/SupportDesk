import { defineConfig, devices } from "@playwright/test";

const frontendOrigin = "http://127.0.0.1:4173";
const backendOrigin = "http://127.0.0.1:4100";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  outputDir: "test-results",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: frontendOrigin,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command:
      "npm run dev -w client -- --host 127.0.0.1 --port 4173 --strictPort",
    url: frontendOrigin,
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: "pipe",
    stderr: "pipe",
    env: { VITE_API_ORIGIN: backendOrigin },
  },
});
