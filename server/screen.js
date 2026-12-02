// Picture screening: looks at the picture itself (the word filter only reads text).
// Uses Claude's image understanding when ANTHROPIC_API_KEY is set on the server.
// Returns { checked, ok, reasons[] }:
//   checked:false  no key set, or the check couldn't run -> a person must look (never auto-approved)
//   ok:false       something in the picture needs a grown-up's eye; reasons say what
// Nothing is ever approved by this check alone: it only holds things back.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5';
const MEDIA = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

const INSTRUCTIONS = `You check pictures for Mosaic, a private picture board for children about 8 to 13 years old.
Grown-ups choose what goes on it. Look only at the picture (and the title given) and decide whether it is fine for those kids to see.

Hold the picture back (ok: false) if it shows or clearly suggests any of these:
- alcohol, drinking, smoking, vaping, drugs or drug gear
- nudity, underwear or swimwear modelling, sexual or suggestive content, romance aimed at adults
- violence, blood, injury, weapons (toy-looking craft swords are fine), scary or gory horror
- self-harm, dieting, weight loss, body measuring, "before and after" bodies, makeup glow-ups or comparing looks
- gambling, hate symbols, rude gestures, swear words in the picture
- a real child's face that is clearly identifiable, or private details such as a full name, school name, address, phone number or licence plate
- advertising for grown-up products, or a large brand logo that is the main subject
Pictures of crafts, food, animals, nature, rooms, drawings, science projects and similar are fine.

Answer in the JSON format. Each reason is one short, plain sentence a parent would understand, such as "Shows a glass of wine." Use an empty list when the picture is fine.`;

const SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    reasons: { type: 'array', items: { type: 'string' } },
  },
  required: ['ok', 'reasons'],
  additionalProperties: false,
};

export function createScreener({ apiKey = process.env.ANTHROPIC_API_KEY, uploadsDir, log = () => {}, client } = {}) {
  const anthropic = client || (apiKey ? new Anthropic({ apiKey }) : null);
  const enabled = !!anthropic;

  async function screen(image, { title = '' } = {}) {
    if (!enabled) return { checked: false, ok: false, reasons: [] };
    const m = /^\/uploads\/([a-f0-9]{32})\.(png|jpg|gif|webp)$/.exec(image || '');
    if (!m) return { checked: false, ok: false, reasons: ['The picture isn’t stored on Mosaic yet.'] };
    let data;
    try { data = readFileSync(path.join(uploadsDir, `${m[1]}.${m[2]}`)).toString('base64'); } catch { return { checked: false, ok: false, reasons: ['The picture file is missing.'] }; }
    try {
      const response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 2000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        system: INSTRUCTIONS,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: MEDIA[m[2]], data } },
            { type: 'text', text: `Title given: ${String(title).slice(0, 200) || '(none)'}` },
          ],
        }],
      });
      if (response.stop_reason === 'refusal') return { checked: true, ok: false, reasons: ['The picture check declined to look at this picture.'] };
      const text = response.content.find((b) => b.type === 'text')?.text || '';
      const out = JSON.parse(text);
      const reasons = Array.isArray(out.reasons) ? out.reasons.map((r) => String(r).slice(0, 200)).slice(0, 5) : [];
      return { checked: true, ok: !!out.ok && !reasons.length, reasons };
    } catch (err) {
      log(`Picture check failed: ${err.message}`);
      return { checked: false, ok: false, reasons: [] };
    }
  }

  return { enabled, screen };
}
