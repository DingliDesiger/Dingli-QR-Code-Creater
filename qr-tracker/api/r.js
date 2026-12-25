// A scanned QR code opens /q/<code>. This counts the scan, then sends the phone to the real link.
import { waitUntil } from '@vercel/functions';
import { callSheet } from '../lib/sheet.js';

const cache = new Map(); // code -> { url, status, until }
const KEEP_MS = 60_000;  // an edited link reaches every phone within a minute

const BOTS = /(?<!cu)bot\b|crawl|spider|facebookexternalhit|^whatsapp\/|telegram|slack|skype|preview|curl|wget|python|headless/i;

function phone(ua) {
  if (/iphone/i.test(ua)) return 'iPhone';
  if (/ipad/i.test(ua)) return 'iPad';
  if (/android/i.test(ua)) return 'Android';
  if (/windows/i.test(ua)) return 'Windows PC';
  if (/macintosh/i.test(ua)) return 'Mac';
  return 'Other';
}
function browser(ua) {
  if (/instagram/i.test(ua)) return 'Instagram';
  if (/fban|fbav/i.test(ua)) return 'Facebook';
  if (/samsungbrowser/i.test(ua)) return 'Samsung Internet';
  if (/edg/i.test(ua)) return 'Edge';
  if (/opr|opera/i.test(ua)) return 'Opera';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/chrome|crios/i.test(ua)) return 'Chrome';
  if (/safari/i.test(ua)) return 'Safari';
  return 'Other';
}
const head = (req, name) => {
  const v = String(req.headers[name] || '');
  try { return decodeURIComponent(v).slice(0, 80); } catch { return v.slice(0, 80); }
};

function page(res, status, title, text, retry) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<body style="margin:0;min-height:100vh;display:grid;place-content:center;padding:24px;text-align:center;font:18px/1.5 Roboto,system-ui,sans-serif;background:#111;color:#fff">
<h1 style="font-size:30px;margin:0 0 8px">${title}</h1><p style="margin:0">${text}</p>
${retry ? '<p><a href="" style="display:inline-block;margin-top:16px;padding:14px 28px;background:#F37021;color:#000;text-decoration:none;font-weight:700">Try again</a></p>' : ''}</body></html>`);
}

function go(res, code, hit) {
  if (!hit.url) return page(res, 404, 'QR code not found', 'This QR code does not exist any more.');
  if (hit.status === 'Paused') return page(res, 200, 'Not active now', 'This QR code is switched off at the moment.');
  res.setHeader('Set-Cookie', `seen=1; Path=/q/${code}; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`);
  res.statusCode = 302;
  res.setHeader('Location', hit.url);
  res.end();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  const code = String(req.query.code || '').toLowerCase();
  if (!/^[a-z0-9]{4,12}$/.test(code)) return page(res, 404, 'QR code not found', 'Please check the QR code and scan again.');

  const ua = String(req.headers['user-agent'] || '');
  const count = req.method === 'GET' && !BOTS.test(ua) && !/prefetch/i.test(String(req.headers['sec-purpose'] || req.headers.purpose || ''));
  const scan = {
    action: 'scan', code, count,
    city: head(req, 'x-vercel-ip-city'),
    region: head(req, 'x-vercel-ip-country-region'),
    country: head(req, 'x-vercel-ip-country'),
    phone: phone(ua), browser: browser(ua),
    first: !/(^|;\s*)seen=1/.test(String(req.headers.cookie || '')),
  };

  const send = async () => {
    const out = await callSheet(scan);
    if (out.error) throw new Error(out.error);
    const hit = { url: out.url || '', status: out.status || '', until: Date.now() + KEEP_MS };
    if (hit.url) cache.set(code, hit);
    return hit;
  };

  const known = cache.get(code);
  if (known && known.until > Date.now()) {
    waitUntil(send().catch((e) => console.error('scan not saved', code, e)));
    return go(res, code, known);
  }
  try {
    go(res, code, await send());
  } catch (e) {
    console.error('scan failed', code, e);
    if (known) return go(res, code, known);
    page(res, 503, 'One moment', 'The link did not open. Please try again.', true);
  }
}
