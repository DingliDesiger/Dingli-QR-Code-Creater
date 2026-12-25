// The dashboard calls this. The password is checked by the Google Apps Script.
import { callSheet } from '../lib/sheet.js';

const ALLOWED = ['list', 'create', 'update', 'delete'];

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const body = (typeof req.body === 'object' && req.body) || {};
  if (body.action === 'ping') return res.status(200).json({ ok: true, ready: !!process.env.SCRIPT_URL });
  if (req.method !== 'POST' || !ALLOWED.includes(body.action)) return res.status(400).json({ error: 'bad request' });
  try {
    const out = await callSheet(body);
    // Printed QR codes must use the project's main address, never a one-off deployment address.
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    out.base = process.env.SITE_URL || (host ? 'https://' + host : '');
    res.status(200).json(out);
  } catch (e) {
    res.status(502).json({ error: 'sheet', detail: String(e.message || e) });
  }
}
