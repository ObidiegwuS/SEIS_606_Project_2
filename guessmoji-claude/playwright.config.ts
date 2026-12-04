import { defineConfig, devices } from "@playwright/test";
import os from "node:os";
import path from "node:path";

/**
 * End-to-end tests: a production build of the app with a fresh SQLite
 * database, sending real SMTP to a local test mail sink. Runs in installed
 * Google Chrome on a desktop and an emulated phone.
 */
const APP_PORT = 3100;
const SMTP_PORT = 2525;
// Separate build folder, so `npm run test:e2e` never rebuilds `.next`, which the live demo serves.
const E2E_DIST_DIR = ".next-e2e";
process.env.E2E_DIR ??= path.join(os.tmpdir(), `guessmoji-e2e-${Date.now()}`);
process.env.E2E_DB ??= path.join(process.env.E2E_DIR, "e2e.db");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: true,
  // CI machines are small: run two browsers at a time, and retry a failed test once.
  // A test that only passes on retry is reported as "flaky", not hidden.
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["github"], ["html", { open: "never" }]]
    : [["list"]],
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    channel: "chrome",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: "chrome" } },
    // iPad Mini viewport and touch, rendered in Chrome.
    { name: "tablet", use: { ...devices["iPad Mini"], browserName: "chromium", channel: "chrome" } },
  ],
  webServer: [
    {
      command: "node e2e/smtp-sink.mjs",
      port: SMTP_PORT,
      env: { E2E_DIR: process.env.E2E_DIR, SMTP_SINK_PORT: String(SMTP_PORT) },
      reuseExistingServer: false,
    },
    {
      command: `npm run build && npm run start -- -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/login`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        NEXT_DIST_DIR: E2E_DIST_DIR,
        DATABASE_PATH: process.env.E2E_DB,
        APP_URL: `http://localhost:${APP_PORT}`,
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(SMTP_PORT),
        SMTP_FROM: "GuessMoji <no-reply@guessmoji.test>",
      },
    },
  ],
});
