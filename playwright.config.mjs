// Testes de navegador do editor (pasta e2e): rodam sobre o dist, com o player do YouTube e a ponte
// da extensão de mentira (e2e/fake-embed.html). Antes: npm run build. Na CI, só no PR develop → main.
import { defineConfig, devices } from '@playwright/test';

const PORT = 8790;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.mjs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    viewport: { width: 1280, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 1000 } } }],
  webServer: { command: `node e2e/server.mjs`, env: { PORT: String(PORT) }, url: `http://127.0.0.1:${PORT}/editor.html`, reuseExistingServer: !process.env.CI },
});
