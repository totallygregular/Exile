import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 40000,
  use: {
    baseURL: "http://127.0.0.1:7349",
    viewport: { width: 1440, height: 940 },
  },
  webServer: {
    command: "uv run python -m exile demo --port 7349",
    url: "http://127.0.0.1:7349",
    reuseExistingServer: false,
  },
});
