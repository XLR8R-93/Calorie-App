import { test } from '@playwright/test';
const U = 'https://au.openfoodfacts.org/api/v3/product/3017624010701.json?fields=code,product_name';
for (const sw of ['allow', 'block'] as const) test.describe(sw, () => {
  test.use({ serviceWorkers: sw });
  test('d', async ({ page }) => {
    const ev: string[] = [];
    page.on('console', (m) => ev.push(`c:${m.type()}:${m.text()}`));
    page.on('requestfailed', (r) => ev.push(`f:${r.url()}:${r.failure()?.errorText}`));
    page.on('response', (r) => r.url().includes('openfood') && ev.push(`r:${r.status()}`));
    await page.goto('./');
    await page.waitForTimeout(1500); await page.reload(); await page.waitForTimeout(500);
    const out = await page.evaluate(async (u) => {
      const o: string[] = [`ctl:${!!navigator.serviceWorker?.controller}`];
      for (const [n, init] of [['plain', {}], ['signal', { signal: AbortSignal.timeout(10000) }], ['nostore', { cache: 'no-store' }]] as [string, RequestInit][]) {
        const t = performance.now();
        try { const r = await fetch(u, init); o.push(`${n}:${r.status}:${(await r.text()).slice(0, 60)}`); } catch (e) { o.push(`${n}:${e}`); }
        o.push(String(Math.round(performance.now() - t)));
      }
      return o;
    }, U);
    console.log(`\n::notice title=diag ${sw}::${JSON.stringify([out, ev]).replace(/[\r\n]/g, ' ')}`);
  });
});
