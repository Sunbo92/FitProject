import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
  use: {
    baseURL: 'http://localhost:4173',
    // Gabarit iPhone, moteur Chromium (seul navigateur installé en CI).
    ...devices['iPhone 14'],
    defaultBrowserType: 'chromium',
  },
})
