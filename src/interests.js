// For You with interests: tiles from the topics a person picked come first, taking turns
// between topics so one doesn't fill the top, then everything else. It only reorders tiles
// the server already let this person see.
export function rankForYou(feed, interests = []) {
  const want = new Map(interests.map((t, i) => [String(t).toLowerCase(), i]));
  if (!want.size) return { mine: [], rest: feed };
  const lanes = interests.map(() => []);
  const rest = [];
  for (const p of feed) {
    // A tile counts for a topic by its own topic first, then by a tag that names a topic
    // ("Slime" tagged on a Science tile also shows for kids who picked Slime).
    let i = want.get(String(p.category || '').toLowerCase());
    if (i === undefined) for (const t of p.tags || []) { const k = want.get(String(t).toLowerCase()); if (k !== undefined) { i = k; break; } }
    if (i === undefined) rest.push(p); else lanes[i].push(p);
  }
  const mine = [];
  for (let k = 0; lanes.some((l) => k < l.length); k++) for (const l of lanes) if (k < l.length) mine.push(l[k]);
  return { mine, rest };
}
