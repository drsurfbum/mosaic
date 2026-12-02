// Sends the few emails Mosaic needs (password reset links) through Resend's HTTPS API.
// Turned on by two settings on the host:
//   RESEND_API_KEY  - from resend.com (free plan: 3,000 emails a month)
//   MAIL_FROM       - e.g. "Mosaic <hello@yourdomain.com>", on a domain verified in Resend
// Without them, `enabled` is false and nothing is sent; the admin can still make a reset
// link for a parent from the Families tab and pass it on.
export function createMailer({ apiKey, from, log = console.log, fetchImpl = globalThis.fetch } = {}) {
  const enabled = !!(apiKey && from);
  async function send({ to, subject, text, html }) {
    if (!enabled) return false;
    try {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, ...(html ? { html } : {}) }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        log(`Email not sent (Resend answered ${res.status}): ${(await res.text().catch(() => '')).slice(0, 300)}`);
        return false;
      }
      return true;
    } catch (err) {
      log(`Email not sent: ${err.message}`);
      return false;
    }
  }
  return { enabled, send };
}
