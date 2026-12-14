// Records the board in use: node scripts/record.mjs <url> <out-dir>
// Shows open-board, watch-board (a new incident arriving) and ack-incident, with a visible pointer and captions.
// Writes <out-dir>/video.webm and <out-dir>/timeline.json (mm:ss of each moment, the ack receipt).
import { chromium } from 'playwright';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';

const [url, outDir = 'rec'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
  timezoneId: 'Europe/Berlin',
  locale: 'en-GB',
});
// Recording aids only (not part of the board): a visible pointer and a caption bar.
await ctx.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    dot.id = '__rec_pointer';
    dot.style.cssText = 'position:fixed;z-index:99999;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(220,0,90,.55);border:2px solid #fff;pointer-events:none;left:-50px;top:-50px;transition:transform .1s';
    document.body.append(dot);
    addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => (dot.style.transform = 'scale(.6)'), true);
    addEventListener('mouseup', () => (dot.style.transform = ''), true);
    const cap = document.createElement('div');
    cap.id = '__rec_caption';
    cap.style.cssText = 'position:fixed;z-index:99998;left:0;right:0;bottom:0;padding:8px 24px;background:#1d1d1f;color:#fff;font:14px/1.4 ui-monospace,monospace;pointer-events:none';
    document.body.append(cap);
  });
});
const page = await ctx.newPage();
const t0 = Date.now();
const mmss = () => { const s = Math.floor((Date.now() - t0) / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const timeline = [];
const mark = (flow, what, extra = {}) => { const e = { at: mmss(), flow, what, ...extra }; timeline.push(e); console.log(JSON.stringify(e)); return e; };
const caption = (text) => page.evaluate((t) => { const c = document.getElementById('__rec_caption'); if (c) c.textContent = t; }, text).catch(() => {});
const receipts = [];
page.on('console', (m) => { const t = m.text(); if (t.startsWith('ack ')) { const [, id, ackedAt, receipt] = t.split(' '); receipts.push({ id, ackedAt, receipt, at: mmss() }); } });
const rows = page.locator('[data-testid="incident-row"]');

// open-board
await page.goto(url);
mark('open-board', 'board opened');
await caption(`open-board · ${url}`);
await rows.first().waitFor();
const build = await page.locator('meta[name="build"]').getAttribute('content');
mark('open-board', 'incidents loaded, loader gone', { rows: await rows.count(), top: await rows.first().getAttribute('data-id'), build });
await caption(`open-board · ${await rows.count()} incidents loaded · build ${build.slice(0, 12)}`);
await page.mouse.move(640, 360);
await page.waitForTimeout(1500);
const sha = page.locator('[data-testid="build-sha"]');
const shaBox = await sha.boundingBox();
await page.mouse.move(shaBox.x + 40, shaBox.y + shaBox.height / 2, { steps: 20 });
await caption(`open-board · footer names the build: ${build}`);
await page.waitForTimeout(2500);

// watch-board: wait for a new incident without a reload
await caption('watch-board · board left open, no reload · waiting for a new incident…');
const before = await rows.first().getAttribute('data-id');
mark('watch-board', 'watching', { top: before });
await page.waitForFunction((id) => document.querySelector('[data-testid="incident-row"]').dataset.id !== id, before, { timeout: 60000, polling: 200 });
const arrived = await rows.first().getAttribute('data-id');
mark('watch-board', 'new incident at the top without a reload', { top: arrived, was: before });
await caption(`watch-board · ${arrived} arrived at the top without a reload (was ${before})`);
await page.waitForTimeout(3000);

// ack-incident: ack the row right after a new arrival (the moment the list moves)
await caption(`ack-incident · acking ${arrived}, the newest incident`);
const target = page.locator(`[data-testid="incident-row"][data-id="${arrived}"] [data-testid="ack"]`);
const box = await target.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 25 });
await page.waitForTimeout(400);
const ackMark = mark('ack-incident', 'Ack clicked', { id: arrived });
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await page.locator(`[data-testid="incident-row"][data-id="${arrived}"] [data-testid="acked"]`).waitFor();
mark('ack-incident', 'row marked acked', { id: arrived });
await caption(`ack-incident · ${arrived} acked`);
await page.waitForTimeout(2000);

// keep watching: show the acked row stays acked while new incidents push it down
await caption('watch-board · board stays open; acked row keeps its mark as new incidents arrive');
const top2 = await rows.first().getAttribute('data-id');
await page.waitForFunction((id) => document.querySelector('[data-testid="incident-row"]').dataset.id !== id, top2, { timeout: 60000, polling: 200 }).catch(() => {});
mark('watch-board', 'another arrival; acked row still acked', { top: await rows.first().getAttribute('data-id'), ackedStill: await page.locator(`[data-id="${arrived}"] [data-testid="acked"]`).count() });
await page.waitForTimeout(3000);

const video = page.video();
await ctx.close();
await browser.close();
renameSync(await video.path(), `${outDir}/video.webm`);
writeFileSync(`${outDir}/timeline.json`, JSON.stringify({ url, build, startedAt: new Date(t0).toISOString(), ackClickAt: ackMark.at, timeline, receipts }, null, 2));
console.log(`wrote ${outDir}/video.webm`);
