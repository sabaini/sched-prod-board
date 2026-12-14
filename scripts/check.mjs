// Checks the plan's flows against a board URL: node scripts/check.mjs <url> [--ack]
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4173/';
const doAck = process.argv.includes('--ack');
const browser = await chromium.launch();
const out = {};

for (const [tz, locale] of [['Pacific/Auckland', 'en-NZ'], ['Europe/Berlin', 'de-DE'], ['America/New_York', 'en-US']]) {
  const ctx = await browser.newContext({ timezoneId: tz, locale });
  const page = await ctx.newPage();
  await page.goto(url);
  const loaderSeen = await page.locator('[data-testid="loader"]').count();
  await page.locator('[data-testid="incident-row"]').first().waitFor();
  const loaderGone = (await page.locator('[data-testid="loader"]').count()) === 0;
  const first = page.locator('[data-testid="incident-row"]').first();
  out[tz] = {
    loaderSeen, loaderGone,
    rows: await page.locator('[data-testid="incident-row"]').count(),
    time: await first.locator('time').textContent(),
    datetime: await first.locator('time').getAttribute('datetime'),
    meta: await page.locator('meta[name="build"]').getAttribute('content'),
    footer: await page.locator('[data-testid="build-sha"]').textContent(),
  };
  if (tz === 'Europe/Berlin') {
    const top0 = await first.getAttribute('data-id');
    const before = await page.locator('[data-testid="incident-row"]').count();
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid="incident-row"]').length > n, before, { timeout: 30000 });
    out.watch = { topBefore: top0, topAfter: await page.locator('[data-testid="incident-row"]').first().getAttribute('data-id'), before, after: await page.locator('[data-testid="incident-row"]').count() };
    if (doAck) {
      const logs = [];
      page.on('console', (m) => logs.push(m.text().slice(0, 40)));
      const row = page.locator('[data-testid="incident-row"]').nth(2);
      const id = await row.getAttribute('data-id');
      await row.locator('[data-testid="ack"]').click();
      await page.locator(`[data-testid="incident-row"][data-id="${id}"] [data-testid="acked"]`).waitFor();
      out.ack = { id, acked: await page.locator(`[data-id="${id}"] [data-testid="acked"]`).textContent(), logs };
    }
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
