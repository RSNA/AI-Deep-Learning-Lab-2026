import { defineConfig, devices } from '@playwright/test'

// Browser tests of the standalone game on the demo pack (engineering spec, section 17.5): the
// site is built and served as it is shipped, with no server behind it. Mac only.
const PORT = Number(process.env.E2E_PORT ?? 5184)
export default defineConfig({
  testDir: 'e2e-standalone',
  timeout: 120_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'off', screenshot: 'off', channel: 'chrome', actionTimeout: 10_000 },
  projects: [
    { name: 'laptop', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1280, height: 720 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome', viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `CONTENT_DIR=content-demo KEPT_DB=none npm run standalone:build && STANDALONE_PORT=${PORT} npm run standalone:preview`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
