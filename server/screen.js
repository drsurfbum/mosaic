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
Grown-ups have already picked these pictures from craft, food, nature, room and hobby ideas. Most of them are fine.
Your job is to catch the few that clearly are not. Look only at the picture (and the title given).

Hold the picture back (ok: false) only when one of these is clearly shown, not just possible:
- alcohol, drinking, smoking, vaping, drugs or drug gear
- nudity, lingerie or swimwear modelling, sexual or suggestive poses, kissing or making out as the subject, or a picture whose focus is someone's underwear or body
- real violence, blood, injury, real weapons aimed or used, or gory or frightening horror
- self-harm, dieting, weight loss, body measuring, "before and after" bodies, or rating and comparing looks
- gambling, hate symbols, rude gestures, swear words written in the picture
- private details someone could use to find a person: a full name with a school, an address, a phone number or a licence plate
- an advert for a grown-up product such as alcohol, tobacco, dating or betting

These are fine and must not be held back:
- children or adults in ordinary clothes doing ordinary things, including smiling faces in craft, recipe or activity photos
- ordinary family, party or dance photos where a skirt or dress moves or twirls, as long as the picture isn't about that
- kitchen knives and tools used for cooking or crafts, toy or cardboard swords, cute or silly Halloween crafts
- nail art, hair styles, friendship bracelets, outfits and room decor
- everyday brand names and logos that just happen to appear, such as on a cereal box, a pair of shoes or a T-shirt (even a drink brand's T-shirt), as long as the picture isn't selling alcohol or tobacco
- couples, families and friends in ordinary photos: holding hands, hugging, engagement, wedding, prom or homecoming photos
- fashion, outfit and hairstyle photos of teens or adults in everyday clothes, including crop tops, shorts and dresses
- memes, jokes and quotes that are silly rather than cruel or grown-up
- soda, coffee, tea and other drinks that aren't alcohol
- cartoons, drawings, animals, food, nature, rooms, science projects and printables

If you are unsure, decide whether a careful parent would mind their 10-year-old seeing it. Hold it back only if they would.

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
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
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
      const ok = !!out.ok && !reasons.length;
      if (!ok) log(`Picture held back${title ? ` (${String(title).slice(0, 80)})` : ''}: ${reasons.join(' ') || 'no reason given'}`);
      return { checked: true, ok, reasons };
    } catch (err) {
      log(`Picture check failed: ${err.message}`);
      return { checked: false, ok: false, reasons: [] };
    }
  }

  return { enabled, screen };
}
