import { defineConfig } from '@playwright/test';

const executablePath = process.env.STITCHWRIGHT_CHROMIUM || undefined;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60000,
  workers: process.env.CI ? 2 : 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 800 },
    launchOptions: { executablePath, args: executablePath ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : [] }
  },
  webServer: { command: 'npm run preview -- --strictPort', url: 'http://127.0.0.1:4173', reuseExistingServer: !process.env.CI }
});
