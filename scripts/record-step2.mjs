// Records the new build (SCHED-4515) in use: node scripts/record.mjs <url> <out-dir>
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

// watch-board: the list holds still; new incidents are counted on the "N new" bar
const bar = page.locator('[data-testid="new-bar"]');
const barText = () => bar.evaluate((b) => (b.hidden ? '' : b.textContent));
await caption('watch-board · board left open, no reload · the list holds still; new incidents wait on the bar');
const before = await rows.first().getAttribute('data-id');
mark('watch-board', 'watching', { top: before });
await page.waitForFunction(() => !document.querySelector('[data-testid="new-bar"]').hidden, null, { timeout: 60000, polling: 'raf' });
mark('watch-board', 'new incident waits on the bar; list did not move', { bar: await barText(), top: await rows.first().getAttribute('data-id') });
await caption(`watch-board · "${await barText()}" · top row is still ${await rows.first().getAttribute('data-id')}`);
await page.waitForTimeout(3000);

// ack-incident, the way a person does it (same as the step-1 recording): pointer rests on the Ack of the row
// we mean; when the next incident lands, the click goes in at once at the same spot on screen.
const meantRow = rows.nth(2);
const meant = await meantRow.getAttribute('data-id');
await caption(`ack-incident · I mean ${meant} (3rd row) · aiming at its Ack`);
const box = await meantRow.locator('[data-testid="ack"]').boundingBox();
const x = box.x + box.width / 2, y = box.y + box.height / 2;
await page.mouse.move(x, y, { steps: 25 });
const barNow = await barText();
mark('ack-incident', 'aiming', { meant, bar: barNow });
await page.waitForFunction((t) => document.querySelector('[data-testid="new-bar"]').textContent !== t, barNow, { timeout: 60000, polling: 'raf' });
await page.waitForTimeout(120);
const under = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('[data-testid="incident-row"]')?.dataset.id, [x, y]);
const ackMark = mark('ack-incident', 'clicked Ack as a new incident landed', { meant, underPointer: under, bar: await barText() });
await page.mouse.click(x, y);
await page.locator(`[data-testid="incident-row"][data-id="${under}"] [data-testid="acked"]`).waitFor();
mark('ack-incident', 'acked', { expected: meant, got: under });
await caption(`ack-incident · an incident landed as I clicked · meant ${meant}, acked ${under} · the list held still`);
await page.waitForTimeout(3500);

// watch-board: the bar brings the new incidents in on click
const barBox = await bar.boundingBox();
await page.mouse.move(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2, { steps: 20 });
const waiting = await barText();
await caption(`watch-board · clicking "${waiting}"`);
await page.waitForTimeout(800);
const topBefore = await rows.first().getAttribute('data-id');
const barMark = mark('watch-board', 'clicked the N new bar', { bar: waiting, top: topBefore });
await page.mouse.click(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2);
await page.waitForTimeout(500);
mark('watch-board', 'new incidents at the top', { top: await rows.first().getAttribute('data-id'), was: topBefore, ackedStill: await page.locator(`[data-id="${under}"] [data-testid="acked"]`).count() });
await caption(`watch-board · new incidents in at the top (${await rows.first().getAttribute('data-id')}) · ${under} still acked`);
await page.waitForTimeout(4000);

const video = page.video();
await ctx.close();
await browser.close();
renameSync(await video.path(), `${outDir}/video.webm`);
writeFileSync(`${outDir}/timeline.json`, JSON.stringify({ url, build, startedAt: new Date(t0).toISOString(), ackClickAt: ackMark.at, barClickAt: barMark.at, meant, acked: under, timeline, receipts }, null, 2));
console.log(`wrote ${outDir}/video.webm`);
