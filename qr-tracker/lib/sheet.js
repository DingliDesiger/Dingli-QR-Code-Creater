// Talks to the Google Apps Script. SCRIPT_URL is set in Vercel > Settings > Environment Variables.
export async function callSheet(body, ms = 20000) {
  const url = process.env.SCRIPT_URL;
  if (!url) return { error: 'setup' };
  const r = await fetch(url.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });
  const text = await r.text();
  try { return JSON.parse(text); } catch { throw new Error('Google Sheet did not answer with data'); }
}
