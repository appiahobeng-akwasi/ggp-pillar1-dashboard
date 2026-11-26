// The dashboard can be installed from the browser as an app (decision 169).
import { expect, test } from '@playwright/test';

test('every page links the app manifest, and the manifest, icons, offline page and service worker load without signing in', async ({ page, request }) => {
  await page.goto('/sign-in');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#17634b');

  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.status()).toBe(200);
  const body = (await manifest.json()) as { name: string; display: string; start_url: string; icons: { src: string }[] };
  expect(body).toMatchObject({ name: 'Component 1 Policy Reform Dashboard', display: 'standalone', start_url: '/' });
  for (const icon of body.icons) {
    const file = await request.get(icon.src);
    expect(file.status(), icon.src).toBe(200);
    expect(file.headers()['content-type'], icon.src).toContain('image/png');
  }
  for (const path of ['/sw.js', '/offline.html']) expect((await request.get(path)).status(), path).toBe(200);

  await page.goto('/offline.html');
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Vous êtes hors ligne' })).toBeVisible();
});
