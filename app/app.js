import { fetchIncidents, ack } from './api.js';

const REFRESH_MS = 2000; // R4

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const status = document.getElementById('status');

/** id -> <li>. Rows are kept and reused across refreshes, so a row never re-renders under the pointer. */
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

/** R1: newest first, new incidents go in at the top; existing rows stay the same DOM nodes. */
function render(incidents) {
  const seen = new Set();
  let prev = null;
  for (const i of incidents) {
    seen.add(i.id);
    let row = rows.get(i.id);
    if (!row) {
      row = buildRow(i);
      rows.set(i.id, row);
    }
    const want = prev ? prev.nextSibling : list.firstChild;
    if (want !== row) list.insertBefore(row, want);
    prev = row;
  }
  for (const [id, row] of rows) {
    if (!seen.has(id)) {
      row.remove();
      rows.delete(id);
    }
  }
  empty.hidden = incidents.length > 0;
}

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
