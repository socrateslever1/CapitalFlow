import { test, expect } from '@playwright/test';

const origin = process.env.CF_E2E_ORIGIN || 'http://127.0.0.1:4173';
const login = page => page.getByRole('button', { name: /^Entrar$/i });
const demo = page => page.getByRole('button', { name: /Modo Demonstração/i });
const readSession = page => page.evaluate(() => {
  const raw = localStorage.getItem('cm_session');
  return raw ? JSON.parse(raw)?.profileId ?? null : null;
});

test.beforeEach(async ({ context, page }) => {
  // Only the local Vite preview can be reached; never contact production,
  // even if the bundle contains an old fallback endpoint.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    return route.abort('blockedbyclient');
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  await page.goto('/');
});

test('login renders password protection and fits viewport', async ({ page }) => {
  await expect(login(page)).toBeVisible();
  const password = page.getByPlaceholder('Senha', { exact: true });
  await expect(password).toBeVisible();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(page.getByPlaceholder('Seu E-mail')).toBeVisible();
  await expect(page.getByRole('button', { name: /Entrar com Google/i })).toBeVisible();
  await expect(demo(page)).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
});

test('demo can reload in its tab but a new independent tab returns to login', async ({ page, context }) => {
  await expect(demo(page)).toBeVisible();
  await demo(page).click();
  await expect.poll(() => readSession(page)).toBe('DEMO');
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('cm_demo_active'))).toBe('1');
  await page.reload();
  await expect.poll(() => readSession(page)).toBe('DEMO');
  const next = await context.newPage();
  try {
    await next.goto('/');
    await expect(login(next)).toBeVisible();
    await expect.poll(() => readSession(next)).not.toBe('DEMO');
  } finally {
    await next.close();
  }
});

test('an old persisted demo marker is discarded at initial load', async ({ page }) => {
  await expect(login(page)).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem('cm_session', JSON.stringify({ profileId: 'DEMO', ts: Date.now() }));
    sessionStorage.removeItem('cm_demo_active');
  });
  await page.reload();
  await expect(login(page)).toBeVisible();
  await expect.poll(() => readSession(page)).not.toBe('DEMO');
});

for (const label of ['Criar Conta', 'Criar conta grátis']) {
  test(`registration via "${label}" opens without submitting or creating an account`, async ({ page }) => {
    await expect(login(page)).toBeVisible();
    const trigger = page.getByRole('button', { name: label, exact: true });
    await expect(trigger).toHaveCount(1);
    await trigger.click();
    await expect(page.getByPlaceholder('Seu Nome')).toBeVisible();
    await expect(page.getByRole('button', { name: /Criar Perfil/i })).toBeVisible();
  });
}
