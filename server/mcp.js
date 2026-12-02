// Admin assistant connection: a Model Context Protocol (MCP) server built into the site.
// Transport: Streamable HTTP at POST /mcp (JSON responses), authenticated with an admin
// assistant key (Authorization: Bearer msc_…) created on the admin page.
// Every tool does something the admin page can do; each call is written to a short log
// the admin can read.
import crypto from 'node:crypto';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { KID_SAFE_PRESET, boardIssues, normalizeDomain, pinIssues } from './safety.js';

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'mosaic-admin', title: 'Mosaic admin', version: '1.1.0' };

const PLACES = ['home', 'ideas-festive', 'ideas-featured'];
const PAGE_TEXT = {
  home: ['heroTitle', 'heroPrimary', 'heroSecondary', 'spotlightTitle', 'spotlightText', 'boardsTitle', 'featuresTitle', 'featuresText', 'signupTitle'],
  ideas: ['title', 'text', 'festiveTitle', 'featuredTitle', 'newTitle'],
};
const PAGE_SECTIONS = {
  home: ['hero', 'spotlight', 'boards', 'features', 'signup'],
  ideas: ['spotlight', 'festive', 'featured', 'whatsNew'],
};

const pinInput = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Title shown under the pin (required).' },
    image: { type: 'string', description: 'Picture: an https:// address, or a /uploads/… address from upload_image. Empty gives a soft illustration.' },
    category: { type: 'string', description: 'Topic, e.g. "Food". Used for filters, boards and search.' },
    description: { type: 'string' },
    link: { type: 'string', description: 'Optional https:// link the pin points to.' },
    visible: { type: 'boolean', description: 'Shown to visitors (default true).' },
    ratio: { type: 'number', description: 'Height ÷ width, 0.5 to 3 (default 1.5).' },
  },
  required: ['title'],
};

const TOOLS = [
  {
    name: 'get_overview',
    title: 'Site overview',
    description: 'Summary of the site: name, pin and board counts (shown/hidden), topics with counts, ideas waiting for review, number of accounts, and the content version.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_pins',
    title: 'List pins',
    description: 'Find pins. Filter by text (title, description or topic), exact topic, and whether they are shown or hidden. Paged.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string' },
        visibility: { type: 'string', enum: ['all', 'shown', 'hidden'] },
        offset: { type: 'integer', minimum: 0 },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'get_pin',
    title: 'Get one pin',
    description: 'Everything about one pin, by id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_pins',
    title: 'Add pins',
    description: 'Add one or many pins (up to 500 per call). New pins go to the top of the feed and are live at once unless visible is false.',
    inputSchema: { type: 'object', properties: { pins: { type: 'array', items: pinInput, minItems: 1, maxItems: 500 } }, required: ['pins'] },
  },
  {
    name: 'update_pin',
    title: 'Edit a pin',
    description: 'Change any fields of a pin. Only the fields you give are changed.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, ...pinInput.properties }, required: ['id'] },
  },
  {
    name: 'set_pins_visibility',
    title: 'Show or hide pins',
    description: 'Show or hide pins by id, or every pin of a topic. Hidden pins disappear from the whole site but are kept.',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } }, category: { type: 'string' }, visible: { type: 'boolean' } },
      required: ['visible'],
    },
    annotations: { idempotentHint: true },
  },
  {
    name: 'delete_pins',
    title: 'Delete pins',
    description: 'Delete pins for good, by id. Prefer hiding when unsure.',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, minItems: 1 } }, required: ['ids'] },
    annotations: { destructiveHint: true },
  },
  {
    name: 'upload_image',
    title: 'Upload a picture',
    description: 'Store a picture on the site (PNG, JPEG, GIF or WebP, up to 8 MB) from base64 data. Returns the /uploads/… address to use as a pin image.',
    inputSchema: {
      type: 'object',
      properties: { data_base64: { type: 'string', description: 'The picture file, base64-encoded (no data: prefix needed).' } },
      required: ['data_base64'],
    },
  },
  {
    name: 'list_boards',
    title: 'List boards',
    description: 'All boards with their topic, cover pins, where they appear and whether they are shown.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_board',
    title: 'Add a board',
    description: 'Create a board. places chooses where it appears: home (start page row), ideas-festive (Explore first row), ideas-featured (Explore featured row).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        category: { type: 'string', description: 'The board page lists shown pins of this topic.' },
        owner: { type: 'string', description: 'Name shown as the board maker.' },
        pinCount: { type: 'integer', minimum: 0 },
        age: { type: 'string', description: 'Short age label, e.g. "2mo".' },
        cover: { type: 'array', items: { type: 'string' }, maxItems: 3, description: 'Up to 3 pin ids for the cover.' },
        places: { type: 'array', items: { type: 'string', enum: PLACES } },
        visible: { type: 'boolean' },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_board',
    title: 'Edit a board',
    description: 'Change any fields of a board by id. Only the fields you give are changed.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' }, title: { type: 'string' }, category: { type: 'string' }, owner: { type: 'string' },
        pinCount: { type: 'integer', minimum: 0 }, age: { type: 'string' },
        cover: { type: 'array', items: { type: 'string' }, maxItems: 3 },
        places: { type: 'array', items: { type: 'string', enum: PLACES } }, visible: { type: 'boolean' },
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_board',
    title: 'Delete a board',
    description: 'Delete a board for good, by id (its pins stay).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: { destructiveHint: true },
  },
  {
    name: 'get_pages',
    title: 'Page text and sections',
    description: 'The editable headings and texts of the Start page (home) and Explore (ideas), and which of their sections are switched on.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'update_page',
    title: 'Edit a page',
    description: `Change headings/texts and switch sections on or off. Text keys — home: ${PAGE_TEXT.home.join(', ')}; ideas: ${PAGE_TEXT.ideas.join(', ')}. Section keys — home: ${PAGE_SECTIONS.home.join(', ')}; ideas: ${PAGE_SECTIONS.ideas.join(', ')}.`,
    inputSchema: {
      type: 'object',
      properties: {
        page: { type: 'string', enum: ['home', 'ideas'] },
        text: { type: 'object', additionalProperties: { type: 'string' } },
        sections: { type: 'object', additionalProperties: { type: 'boolean' } },
      },
      required: ['page'],
    },
  },
  {
    name: 'get_settings',
    title: 'Site settings and feed rules',
    description: 'Site name and description, the Explore topic tabs, which topics the home feed shows, blocked words, allowed link sites, and whether Explore shows the log-in prompt.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'update_settings',
    title: 'Change settings and feed rules',
    description: 'Change any of: site_name, tagline, explore_topics (tab labels), homefeed_topics (empty = all topics), blocked_words (pins/boards containing them as whole words are never shown), allowed_link_domains (when not empty, pin links to other sites are removed for visitors), show_login_prompt.',
    inputSchema: {
      type: 'object',
      properties: {
        site_name: { type: 'string' }, tagline: { type: 'string' },
        explore_topics: { type: 'array', items: { type: 'string' } },
        homefeed_topics: { type: 'array', items: { type: 'string' } },
        blocked_words: { type: 'array', items: { type: 'string' } },
        allowed_link_domains: { type: 'array', items: { type: 'string' }, description: 'Sites pins may link to, e.g. ["pbskids.org"]. Subdomains count. Empty = no links are shown to kids.' },
        show_login_prompt: { type: 'boolean' },
      },
    },
  },
  {
    name: 'list_submissions',
    title: 'Review queue',
    description: 'Ideas shared by visitors. status: pending (default), approved, rejected or all. Each one lists safety_flags: reasons it breaks the site rules (blocked words, link site, topic outside the kid topics).',
    inputSchema: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['pending', 'approved', 'rejected', 'all'] }, limit: { type: 'integer', minimum: 1, maximum: 200 } },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'safety_scan',
    title: 'Kid-safety check',
    description: 'Check content against the site rules and list what needs a parent\'s look: pins and boards with blocked words, pin links to sites not on the allowed list, pins whose topic is not one of the kid topics (the Explore tabs, or the topics you pass), and flagged ideas waiting for review. Read-only: nothing is changed. Items with blocked words are already hidden from visitors; the rest are not until you act.',
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['shown', 'all'], description: 'shown (default): only what is switched on. all: hidden items too.' },
        topics: { type: 'array', items: { type: 'string' }, description: 'Kid topics to check against. Default: the Explore topic tabs (ignoring "All"). Pass [] to skip the topic check.' },
        limit: { type: 'integer', minimum: 1, maximum: 500 },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'apply_kid_safe_preset',
    title: 'Kid-safe starter rules',
    description: 'Set up kid-safe starter rules: add a starter list of blocked words (kept alongside existing ones), make the Explore tabs and home feed use kid topics, and hide (not delete) shown pins whose topic is not a kid topic. Preview by default; pass apply: true to make the changes. Show the preview to the parent before applying.',
    inputSchema: {
      type: 'object',
      properties: {
        apply: { type: 'boolean', description: 'false (default) only shows what would change.' },
        topics: { type: 'array', items: { type: 'string' }, description: `Kid topics. Default: ${KID_SAFE_PRESET.topics.join(', ')}.` },
        extra_blocked_words: { type: 'array', items: { type: 'string' } },
        allowed_link_domains: { type: 'array', items: { type: 'string' }, description: 'Optional: also limit pin links to these sites.' },
      },
    },
  },
  {
    name: 'get_activity_log',
    title: 'Recent activity',
    description: 'What changed recently: actions taken by assistant keys (newest first) and recently reviewed shared ideas, so a parent can see who approved or declined what.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200 } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'approve_submission',
    title: 'Approve a shared idea',
    description: 'Put a shared idea on the site, optionally fixing its title or topic first.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, category: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'reject_submission',
    title: 'Decline a shared idea',
    description: 'Decline a shared idea, with an optional short reason the person will see.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, note: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'export_content',
    title: 'Download a backup',
    description: 'Everything visitors can see (pins, boards, page text, settings) as one JSON object, the same as the admin page backup.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'import_content',
    title: 'Load a backup',
    description: 'Replace all site content with a backup object (needs pins and boards lists). Requires confirm: true.',
    inputSchema: {
      type: 'object',
      properties: { content: { type: 'object' }, confirm: { type: 'boolean' } },
      required: ['content', 'confirm'],
    },
    annotations: { destructiveHint: true },
  },
];

class ToolError extends Error {}
const fail = (msg) => { throw new ToolError(msg); };

export function createMcp(ctx) {
  const { S, db, uploadsDir, cleanPin, cleanBoard, cleanContent, sniffImage, str, reviewSubmission, sharedBy } = ctx;
  const changed = () => { S.rev += 1; db.save(); };
  const pins = () => S.content.pins;
  const boards = () => S.content.boards;
  const pinView = (p) => ({ id: p.id, title: p.title, category: p.category, visible: p.visible !== false, image: p.image || null, link: p.link || null, ...(p.submittedBy ? { submittedBy: sharedBy(p.submittedBy) } : {}) });
  const needPin = (id) => pins().find((p) => p.id === id) || fail(`No pin with id "${id}".`);
  const needBoard = (id) => boards().find((b) => b.id === id) || fail(`No board with id "${id}".`);
  const kidTopics = () => (S.content.categories || []).filter((t) => t.toLowerCase() !== 'all');
  const domains = (a) => {
    const list = strings(a, 'allowed_link_domains');
    const bad = list.filter((d) => !normalizeDomain(d));
    if (bad.length) fail(`Not a site name: ${bad.join(', ')}. Use names like pbskids.org.`);
    return [...new Set(list.map(normalizeDomain))];
  };
  const strings = (a, field) => {
    if (!Array.isArray(a) || a.some((x) => typeof x !== 'string')) fail(`${field} must be a list of text.`);
    return a.map((x) => x.trim()).filter(Boolean);
  };

  const run = {
    get_overview() {
      const topics = {};
      for (const p of pins()) topics[p.category] = (topics[p.category] || 0) + 1;
      const shown = pins().filter((p) => p.visible !== false).length;
      return {
        site: S.content.site,
        pins: { total: pins().length, shown, hidden: pins().length - shown },
        boards: { total: boards().length, shown: boards().filter((b) => b.visible !== false).length },
        topics,
        reviewQueue: { pending: S.submissions.filter((s) => s.status === 'pending').length },
        accounts: S.users.length,
        contentVersion: S.rev,
      };
    },
    list_pins({ query = '', category = '', visibility = 'all', offset = 0, limit = 50 }) {
      const q = String(query).toLowerCase();
      const cat = String(category).toLowerCase();
      const list = pins().filter((p) => (!q || `${p.title} ${p.description} ${p.category}`.toLowerCase().includes(q))
        && (!cat || p.category.toLowerCase() === cat)
        && (visibility === 'all' || (visibility === 'shown') === (p.visible !== false)));
      const lim = Math.min(200, Math.max(1, Number(limit) || 50));
      const off = Math.max(0, Number(offset) || 0);
      return { total: list.length, offset: off, pins: list.slice(off, off + lim).map(pinView) };
    },
    get_pin({ id }) {
      return needPin(id);
    },
    add_pins({ pins: list }) {
      if (!Array.isArray(list) || !list.length) fail('Give a list of pins.');
      if (list.length > 500) fail('At most 500 pins per call.');
      const start = pins().length;
      const added = list.map((x, i) => cleanPin({ ...x, id: undefined }, start + i)).filter(Boolean);
      if (!added.length) fail('Nothing added: each pin needs a title.');
      S.content.pins = [...added, ...pins()];
      changed();
      return { added: added.map(pinView), skipped: list.length - added.length };
    },
    update_pin({ id, ...fields }) {
      const old = needPin(id);
      const next = cleanPin({ ...old, ...fields, id: old.id });
      if (!next) fail('A pin needs a title.');
      if (fields.image && !next.image) fail('The picture must be an https:// address or an /uploads/… address from upload_image.');
      Object.assign(old, next);
      changed();
      return pinView(old);
    },
    set_pins_visibility({ ids, category, visible }) {
      if (typeof visible !== 'boolean') fail('visible must be true or false.');
      if (!ids && !category) fail('Give pin ids or a topic.');
      const idSet = ids ? new Set(strings(ids, 'ids')) : null;
      const cat = category ? String(category).toLowerCase() : null;
      let count = 0;
      for (const p of pins()) {
        if ((idSet && idSet.has(p.id)) || (cat && p.category.toLowerCase() === cat)) { p.visible = visible; count += 1; }
      }
      if (!count) fail('No pins matched.');
      changed();
      return { changed: count, visible };
    },
    delete_pins({ ids }) {
      const idSet = new Set(strings(ids, 'ids'));
      const before = pins().length;
      S.content.pins = pins().filter((p) => !idSet.has(p.id));
      const removed = before - pins().length;
      if (!removed) fail('No pins matched those ids.');
      changed();
      return { deleted: removed };
    },
    upload_image({ data_base64 }) {
      const raw = String(data_base64 || '').replace(/^data:[^,]*,/, '');
      const buf = Buffer.from(raw, 'base64');
      if (!buf.length) fail('No picture data.');
      if (buf.length > 8 * 1024 * 1024) fail('The picture is larger than 8 MB.');
      const ext = sniffImage(buf) || fail('That is not a PNG, JPEG, GIF or WebP picture.');
      const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
      writeFileSync(path.join(uploadsDir, name), buf);
      return { url: `/uploads/${name}` };
    },
    list_boards() {
      return { boards: boards() };
    },
    add_board(fields) {
      const b = cleanBoard({ ...fields, id: undefined }) || fail('A board needs a title.');
      boards().push(b);
      changed();
      return b;
    },
    update_board({ id, ...fields }) {
      const old = needBoard(id);
      const next = cleanBoard({ ...old, ...fields, id: old.id }) || fail('A board needs a title.');
      Object.assign(old, next);
      changed();
      return old;
    },
    delete_board({ id }) {
      needBoard(id);
      S.content.boards = boards().filter((b) => b.id !== id);
      changed();
      return { deleted: id };
    },
    get_pages() {
      const out = {};
      for (const page of ['home', 'ideas']) {
        const pg = S.content.pages?.[page] || {};
        out[page] = {
          text: Object.fromEntries(PAGE_TEXT[page].map((k) => [k, pg[k] ?? ''])),
          sections: Object.fromEntries(PAGE_SECTIONS[page].map((k) => [k, pg.sections?.[k] !== false])),
        };
      }
      return out;
    },
    update_page({ page, text = {}, sections = {} }) {
      if (!PAGE_TEXT[page]) fail('page must be "home" or "ideas".');
      S.content.pages ||= {};
      const pg = (S.content.pages[page] ||= {});
      for (const [k, v] of Object.entries(text || {})) {
        if (!PAGE_TEXT[page].includes(k)) fail(`"${k}" isn't an editable text on ${page}. Editable: ${PAGE_TEXT[page].join(', ')}.`);
        pg[k] = str(v, 300);
      }
      for (const [k, v] of Object.entries(sections || {})) {
        if (!PAGE_SECTIONS[page].includes(k)) fail(`"${k}" isn't a section on ${page}. Sections: ${PAGE_SECTIONS[page].join(', ')}.`);
        pg.sections = { ...(pg.sections || {}), [k]: !!v };
      }
      changed();
      return run.get_pages()[page];
    },
    get_settings() {
      const c = S.content;
      return {
        site_name: c.site?.name, tagline: c.site?.tagline || '',
        explore_topics: c.categories || [],
        homefeed_topics: c.settings?.homefeedCategories || [],
        blocked_words: c.settings?.blockedWords || [],
        allowed_link_domains: c.settings?.allowedLinkDomains || [],
        show_login_prompt: !!c.settings?.showLoginPrompt,
      };
    },
    update_settings(b) {
      const c = S.content;
      c.site ||= {};
      c.settings ||= {};
      if (b.site_name !== undefined) c.site.name = str(b.site_name, 60) || fail('site_name can’t be empty.');
      if (b.tagline !== undefined) c.site.tagline = str(b.tagline, 300);
      if (b.explore_topics !== undefined) c.categories = strings(b.explore_topics, 'explore_topics').slice(0, 100);
      if (b.homefeed_topics !== undefined) c.settings.homefeedCategories = strings(b.homefeed_topics, 'homefeed_topics').slice(0, 200);
      if (b.blocked_words !== undefined) c.settings.blockedWords = strings(b.blocked_words, 'blocked_words').slice(0, 500);
      if (b.allowed_link_domains !== undefined) c.settings.allowedLinkDomains = domains(b.allowed_link_domains);
      if (b.show_login_prompt !== undefined) c.settings.showLoginPrompt = !!b.show_login_prompt;
      changed();
      return run.get_settings();
    },
    list_submissions({ status = 'pending', limit = 50 }) {
      const list = S.submissions.filter((s) => status === 'all' || s.status === status);
      const lim = Math.min(200, Math.max(1, Number(limit) || 50));
      return {
        total: list.length,
        submissions: list.slice(0, lim).map((s) => ({ id: s.id, status: s.status, sharedBy: sharedBy(s.userId), auto_filter: s.auto?.blocked ? s.auto.reasons : undefined, created: new Date(s.created).toISOString(), note: s.note || undefined, pin: pinView(s.pin), description: s.pin.description, safety_flags: pinIssues(s.pin, S.content.settings, { topics: kidTopics() }) })),
      };
    },
    safety_scan({ scope = 'shown', topics, limit = 100 }) {
      const kid = topics === undefined ? kidTopics() : strings(topics, 'topics');
      const settings = S.content.settings || {};
      const inScope = (x) => scope === 'all' || x.visible !== false;
      const flagged = [];
      let checked = 0;
      for (const p of pins().filter(inScope)) {
        checked += 1;
        const reasons = pinIssues(p, settings, { topics: kid });
        if (reasons.length) flagged.push({ kind: 'pin', id: p.id, title: p.title, category: p.category, visible: p.visible !== false, reasons });
      }
      for (const b of boards().filter(inScope)) {
        checked += 1;
        const reasons = boardIssues(b, settings);
        if (reasons.length) flagged.push({ kind: 'board', id: b.id, title: b.title, visible: b.visible !== false, reasons });
      }
      for (const sub of S.submissions.filter((x) => x.status === 'pending')) {
        checked += 1;
        const reasons = pinIssues(sub.pin, settings, { topics: kid });
        if (reasons.length) flagged.push({ kind: 'submission', id: sub.id, title: sub.pin.title, sharedBy: sharedBy(sub.userId), reasons });
      }
      const lim = Math.min(500, Math.max(1, Number(limit) || 100));
      return {
        checked,
        flaggedCount: flagged.length,
        kidTopics: kid,
        blockedWordCount: (settings.blockedWords || []).length,
        linkRule: (settings.allowedLinkDomains || []).length ? `only ${settings.allowedLinkDomains.join(', ')}` : 'no links (no allowed list set, so links are hidden from kids)',
        flagged: flagged.slice(0, lim),
      };
    },
    apply_kid_safe_preset({ apply = false, topics, extra_blocked_words = [], allowed_link_domains }) {
      const kid = topics === undefined ? KID_SAFE_PRESET.topics : strings(topics, 'topics');
      if (!kid.length) fail('Give at least one kid topic.');
      const c = S.content;
      const current = c.settings?.blockedWords || [];
      const have = new Set(current.map((w) => w.toLowerCase()));
      const addWords = [...KID_SAFE_PRESET.blockedWords, ...strings(extra_blocked_words, 'extra_blocked_words')].filter((w) => {
        const k = w.toLowerCase();
        if (have.has(k)) return false;
        have.add(k);
        return true;
      });
      const kidSet = new Set(kid.map((t) => t.toLowerCase()));
      const toHide = pins().filter((p) => p.visible !== false && !kidSet.has(String(p.category).toLowerCase()));
      const links = allowed_link_domains === undefined ? undefined : domains(allowed_link_domains);
      const plan = {
        applied: !!apply,
        blockedWordsAdded: addWords,
        exploreTopics: ['All', ...kid],
        homefeedTopics: kid,
        pinsToHide: toHide.length,
        pinsToHideByTopic: toHide.reduce((m, p) => ({ ...m, [p.category]: (m[p.category] || 0) + 1 }), {}),
        ...(links ? { allowedLinkDomains: links } : {}),
      };
      if (apply !== true) return { ...plan, note: 'Preview only. Call again with apply: true to make these changes.' };
      c.settings ||= {};
      c.settings.blockedWords = [...current, ...addWords].slice(0, 500);
      c.categories = ['All', ...kid];
      c.settings.homefeedCategories = kid;
      if (links) c.settings.allowedLinkDomains = links;
      for (const p of toHide) p.visible = false;
      changed();
      return plan;
    },
    get_activity_log({ limit = 30 }) {
      const lim = Math.min(200, Math.max(1, Number(limit) || 30));
      return {
        assistantActions: S.mcpLog.slice(0, lim).map((l) => ({ time: new Date(l.time).toISOString(), key: l.key, tool: l.tool, ok: l.ok, detail: l.detail || undefined })),
        recentReviews: S.submissions.filter((x) => x.reviewed).sort((a, b) => b.reviewed - a.reviewed).slice(0, lim)
          .map((x) => ({ time: new Date(x.reviewed).toISOString(), id: x.id, title: x.pin.title, sharedBy: sharedBy(x.userId), status: x.status, note: x.note || undefined })),
      };
    },
    approve_submission({ id, title, category }) {
      const sub = wrap(() => reviewSubmission(id, 'approve', { title, category }));
      return { approved: id, pin: pinView(pins().find((p) => p.id === sub.pinId)) };
    },
    reject_submission({ id, note }) {
      wrap(() => reviewSubmission(id, 'reject', { note }));
      return { declined: id };
    },
    export_content() {
      return { ...S.content, rev: S.rev };
    },
    import_content({ content, confirm }) {
      if (confirm !== true) fail('Set confirm to true to replace all site content.');
      S.content = wrap(() => cleanContent(content, S.content));
      changed();
      return { replaced: true, pins: pins().length, boards: boards().length };
    },
  };

  // Server errors (like "already reviewed") become tool errors the assistant can read.
  function wrap(fn) {
    try { return fn(); } catch (err) { throw new ToolError(err.message); }
  }

  function logCall(tokenName, tool, ok, detail) {
    S.mcpLog.unshift({ time: Date.now(), key: tokenName, tool, ok, detail: str(detail, 200) });
    S.mcpLog.length = Math.min(S.mcpLog.length, 200);
  }

  async function handleOne(msg, meta) {
    const isObj = msg && typeof msg === 'object' && !Array.isArray(msg);
    if (!isObj || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      // responses from the client (e.g. to pings we never send) need no answer
      if (isObj && msg.jsonrpc === '2.0' && ('result' in msg || 'error' in msg)) return null;
      return { jsonrpc: '2.0', id: isObj && 'id' in msg ? msg.id : null, error: { code: -32600, message: 'Invalid request' } };
    }
    const notification = !('id' in msg);
    const ok = (result) => (notification ? null : { jsonrpc: '2.0', id: msg.id, result });
    const err = (code, message) => (notification ? null : { jsonrpc: '2.0', id: msg.id, error: { code, message } });

    switch (msg.method) {
      case 'initialize': {
        const asked = msg.params?.protocolVersion;
        return ok({
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: 'Tools for running this Mosaic site as its admin. Mosaic is a parent-curated idea board for children, so treat every change as something kids will see. Changes are live for every visitor at once. Check get_overview first, run safety_scan before and after bulk changes, prefer hiding pins over deleting them, and show a parent the preview of apply_kid_safe_preset before applying it. Only approve shared ideas that are clearly fine for children; when unsure, leave them pending for a parent.',
        });
      }
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: TOOLS });
      case 'tools/call': {
        const name = msg.params?.name;
        const args = msg.params?.arguments ?? {};
        if (!run[name]) return err(-32602, `Unknown tool: ${name}`);
        if (typeof args !== 'object' || Array.isArray(args)) return err(-32602, 'arguments must be an object');
        const tool = TOOLS.find((t) => t.name === name);
        const missing = (tool.inputSchema.required || []).filter((k) => args[k] === undefined);
        if (missing.length) return ok({ content: [{ type: 'text', text: `Missing: ${missing.join(', ')}` }], isError: true });
        try {
          const result = await run[name](args);
          logCall(meta.tokenName, name, true, summarize(name, args));
          db.save();
          return ok({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result });
        } catch (e) {
          const message = e instanceof ToolError ? e.message : 'Something went wrong on the server while doing that.';
          if (!(e instanceof ToolError)) console.error(e);
          logCall(meta.tokenName, name, false, message);
          db.save();
          return ok({ content: [{ type: 'text', text: message }], isError: true });
        }
      }
      default:
        return err(-32601, `Method not found: ${msg.method}`);
    }
  }

  function summarize(name, a) {
    if (name === 'add_pins') return `${a.pins?.length || 0} pins`;
    if (name === 'set_pins_visibility') return `${a.visible ? 'show' : 'hide'} ${a.ids ? `${a.ids.length} pins` : `topic ${a.category}`}`;
    if (name === 'delete_pins') return `${a.ids?.length || 0} pins`;
    if (name === 'apply_kid_safe_preset') return a.apply ? 'applied' : 'preview';
    if (a.id) return String(a.id);
    if (a.page) return String(a.page);
    return '';
  }

  return {
    async handle(msg, meta) {
      if (Array.isArray(msg)) {
        if (!msg.length) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } };
        const out = (await Promise.all(msg.map((m) => handleOne(m, meta)))).filter(Boolean);
        return out.length ? out : null;
      }
      return handleOne(msg, meta);
    },
    tools: TOOLS,
  };
}
