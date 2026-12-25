/**
 * QR Tracker - Google Sheet side.
 * 1. Change ADMIN_PASSWORD below.
 * 2. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.
 */
const ADMIN_PASSWORD = 'change-me';

const QR = { name: 'QR Codes', head: ['Code', 'Name', 'Place', 'Goes to', 'Status', 'Created'] };
const SCANS = { name: 'Scans', head: ['Time', 'Code', 'QR name', 'Place', 'City', 'Region', 'Country', 'Phone', 'Browser', 'First time'] };
const SEND_LAST = 10000; // newest scans sent to the dashboard; the sheet keeps all of them

function doGet() {
  return json_({ ok: true, message: 'QR Tracker is working. Paste this page address in Vercel as SCRIPT_URL.' });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'bad request' }); }
  if (b.action === 'scan') return json_(scan_(b));
  if (ADMIN_PASSWORD === 'change-me') return json_({ error: 'default-password' });
  if (b.password !== ADMIN_PASSWORD) { Utilities.sleep(1000); return json_({ error: 'password' }); }
  if (b.action === 'list') return json_(list_());
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (b.action === 'create') return json_(create_(b));
    if (b.action === 'update') return json_(update_(b));
    if (b.action === 'delete') return json_(delete_(b));
    return json_({ error: 'bad request' });
  } finally { lock.releaseLock(); }
}

function scan_(b) {
  const q = find_(String(b.code || ''));
  if (!q) return { url: '' };
  if (b.count && q.status !== 'Paused') {
    sheet_(SCANS).appendRow([new Date(), t_(q.code), t_(q.name), t_(q.place), t_(b.city), t_(b.region), t_(b.country), t_(b.phone), t_(b.browser), b.first ? 'Yes' : 'No']);
  }
  return { url: q.url, status: q.status };
}

function list_() {
  const qrs = rows_(QR).map(toQr_);
  const all = rows_(SCANS);
  const totals = {};
  all.forEach(function (r) {
    const c = totals[r[1]] || (totals[r[1]] = { scans: 0, first: 0, last: 0 });
    c.scans++;
    if (r[9] === 'Yes') c.first++;
    c.last = Math.max(c.last, +new Date(r[0]));
  });
  const scans = all.slice(-SEND_LAST).map(function (r) {
    return [+new Date(r[0]), String(r[1]), String(r[2]), String(r[3]), String(r[4]), String(r[5]), String(r[6]), String(r[7]), String(r[8]), r[9] === 'Yes' ? 1 : 0];
  });
  return { ok: true, qrs: qrs, totals: totals, scans: scans, allScans: all.length };
}

function create_(b) {
  const url = link_(b.url);
  if (!url) return { error: 'link' };
  const places = (b.places && b.places.length ? b.places : ['']).slice(0, 100);
  const used = {};
  rows_(QR).forEach(function (r) { used[r[0]] = 1; });
  const now = new Date();
  const made = places.map(function (p) {
    let code;
    do { code = newCode_(); } while (used[code]);
    used[code] = 1;
    return [code, String(b.name || '').slice(0, 120), String(p).slice(0, 120), url, 'Active', now];
  });
  const s = sheet_(QR);
  s.getRange(s.getLastRow() + 1, 1, made.length, 6).setValues(made.map(function (r) {
    return [t_(r[0]), t_(r[1]), t_(r[2]), t_(r[3]), r[4], r[5]];
  }));
  return { ok: true, made: made.map(toQr_) };
}

function update_(b) {
  const q = find_(String(b.code || ''));
  if (!q) return { error: 'not found' };
  const url = link_(b.url);
  if (!url) return { error: 'link' };
  sheet_(QR).getRange(q.row, 2, 1, 4).setValues([[t_(String(b.name || '').slice(0, 120)), t_(String(b.place || '').slice(0, 120)), t_(url), b.status === 'Paused' ? 'Paused' : 'Active']]);
  return { ok: true };
}

function delete_(b) {
  const q = find_(String(b.code || ''));
  if (q) sheet_(QR).deleteRow(q.row);
  return { ok: true };
}

// ---- helpers ----
function sheet_(def) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(def.name);
  if (!s) {
    s = ss.insertSheet(def.name);
    s.getRange(1, 1, 1, def.head.length).setValues([def.head]).setFontWeight('bold').setBackground('#F37021');
    s.setFrozenRows(1);
  }
  return s;
}
function rows_(def) {
  const s = sheet_(def), n = s.getLastRow() - 1;
  return n > 0 ? s.getRange(2, 1, n, def.head.length).getValues() : [];
}
function toQr_(r) {
  return { code: String(r[0]), name: String(r[1]), place: String(r[2]), url: String(r[3]), status: r[4] === 'Paused' ? 'Paused' : 'Active', created: +new Date(r[5]) };
}
function find_(code) {
  const rows = rows_(QR);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === code) { const q = toQr_(rows[i]); q.row = i + 2; return q; }
  }
  return null;
}
function link_(u) {
  u = String(u || '').trim();
  return /^https?:\/\/[^\s\/]+\.[^\s]+$/i.test(u) && u.length <= 2000 ? u : '';
}
// Leading apostrophe: Sheets keeps the value as plain text (never a date or a formula).
function t_(v) { v = String(v == null ? '' : v); return v ? "'" + v : ''; }
function newCode_() {
  const a = 'bcdfghjkmnpqrstvwxz', all = a + '23456789';
  let c = a[Math.floor(Math.random() * a.length)];
  while (c.length < 6) c += all[Math.floor(Math.random() * all.length)];
  return c;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
