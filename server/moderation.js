// Checks for tiles kids (and parents) share, before a person reviews them.
//   1. The fixed content bans (drugs, alcohol, eating disorders, sexual content, violence,
//      self-harm, gambling, hate) turn a tile down at once, with the reason saved.
//   2. The admin's own blocked words do the same.
//   3. Anything that gets past both waits in the review queue for a person.
// Pictures can't be read by this filter, which is why a person always looks at every tile
// before anyone else can see it.
import { checkContentBans, describeBans } from './content-bans.js';
import { blockedMatcher } from './safety.js';
import { tileText } from './tile-media.js';

export function autoReview(pin, settings = {}) {
  const bans = checkContentBans(tileText(pin));
  const reasons = [...bans.reasons];
  const words = blockedMatcher(settings.blockedWords)(tileText(pin));
  for (const w of words) reasons.push({ category: 'blockedWord', label: 'a word on this site’s blocked list', word: w });
  return { blocked: reasons.length > 0, reasons, checked: Date.now() };
}

// The note a kid sees on a tile the filter turned down. It names the kind of topic, not
// the matched word, so the message itself stays kid-friendly.
export function kidNote(reasons) {
  const labels = [...new Set((reasons || []).map((r) => r.label))];
  return `Mosaic can’t share tiles about ${labels.join(' or ')}. Try a different idea!`;
}

export { describeBans };
