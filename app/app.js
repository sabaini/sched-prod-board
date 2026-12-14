import { fetchIncidents, ack } from './api.js';

const REFRESH_MS = 2000; // R4

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const status = document.getElementById('status');
const newBar = document.querySelector('[data-testid="new-bar"]');

/** id -> <li>. A row on screen stays the same DOM node at the same place until on-call asks for new ones. */
const rows = new Map();
/** id -> ackedAt, for every incident acked from this board. */
const acked = new Map();

// R5: the viewer's own zone and the viewer's own date order (en-GB, de, fr … day first; en-US month first).
const timeFmt = new Intl.DateTimeFormat(undefined, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZoneName: 'short',
});
const localTime = (iso) => timeFmt.format(new Date(iso));
const clockFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

function markAcked(row, ackedAt) {
  const cell = row.querySelector('.act');
  cell.replaceChildren(el('span', { 'data-testid': 'acked', class: 'acked', title: ackedAt }, `acked ${clockFmt.format(new Date(ackedAt))}`));
  row.classList.add('is-acked');
}

function buildRow(i) {
  const row = el('li', { 'data-testid': 'incident-row', 'data-id': i.id, class: `row ${i.severity}` });
  row.append(
    el('span', { class: 'id' }, i.id),
    el('span', { class: 'sev' }, i.severity),
    el('span', { class: 'what' }, `${i.service} · ${i.region} · ${i.summary}`),
    el('time', { datetime: i.openedAt, title: i.openedAt }, localTime(i.openedAt)),
  );
  const act = el('span', { class: 'act' });
  act.append(el('button', { type: 'button', 'data-testid': 'ack', class: 'ack' }, 'Ack'));
  row.append(act);
  if (acked.has(i.id)) markAcked(row, acked.get(i.id));
  return row;
}

/** The last answer from the API, newest first. */
let latest = [];

/**
 * R1 (product, after SCHED-4511's evidence): the list holds still while it is on screen. Rows on screen are
 * never moved or removed; incidents that are not on screen yet are put in at their place (newest first)
 * only when on-call asks for them with the "N new" bar (or when the board is still empty).
 */
function place(incidents) {
  let prev = null;
  for (const i of incidents) {
    let row = rows.get(i.id);
    if (!row) {
      row = buildRow(i);
      rows.set(i.id, row);
      list.insertBefore(row, prev ? prev.nextSibling : list.firstChild);
    }
    prev = row;
  }
  empty.hidden = rows.size > 0;
}

/** The "N new" bar: how many incidents wait off screen. Its slot keeps its height, so it never moves the list. */
function updateNewBar() {
  const waiting = latest.filter((i) => !rows.has(i.id));
  const sev1 = waiting.filter((i) => i.severity === 'sev1').length;
  newBar.hidden = waiting.length === 0;
  newBar.textContent = waiting.length
    ? `${waiting.length} new incident${waiting.length === 1 ? '' : 's'}${sev1 ? ` (${sev1} sev1)` : ''} · show`
    : '';
}

function render(incidents) {
  latest = incidents;
  if (rows.size === 0) place(incidents); // nothing on screen to hold still yet
  else empty.hidden = true;
  updateNewBar();
}

newBar.addEventListener('click', () => {
  place(latest);
  updateNewBar();
});

// R2: Ack acks the row it sits in.
list.addEventListener('click', async (ev) => {
  const button = ev.target.closest('[data-testid="ack"]');
  if (!button) return;
  const row = button.closest('[data-testid="incident-row"]');
  const id = row.dataset.id;
  button.disabled = true;
  button.textContent = 'Acking…';
  try {
    const reply = await ack(id);
    acked.set(reply.id, reply.ackedAt);
    markAcked(row, reply.ackedAt);
  } catch (err) {
    console.error(err);
    button.disabled = false;
    button.textContent = 'Ack';
    button.title = String(err.message ?? err);
  }
});

// R3 + R4: loader until the first answer, then refresh every 2 s while the board is open.
let loaded = false;
async function refresh() {
  try {
    const page = await fetchIncidents();
    render(page.incidents);
    if (!loaded) {
      loaded = true;
      loader.remove();
    }
    status.textContent = `updated ${new Date(page.updatedAt).toLocaleTimeString()}`;
    status.classList.remove('stale');
  } catch (err) {
    console.error(err);
    status.textContent = 'connection lost, retrying…';
    status.classList.add('stale');
  } finally {
    setTimeout(refresh, REFRESH_MS);
  }
}
refresh();
