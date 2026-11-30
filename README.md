# Mosaic

A visual ideas site where the admin decides what appears, visitors can save ideas and
share their own, and every shared idea waits in a review queue until the admin approves it.

## Running it with the server (all features)

Needs Node.js 20 or newer.

```
npm install
npm run build
npm start
```

Then open http://localhost:8080. The first time it starts, the server creates the admin
account and writes its login to `data/admin-login.txt`. Log in at `/admin/`, change the
password under **Site & settings**, then delete that file.

Optional settings when starting: `PORT` (default 8080), `DATA_DIR` (default `data/`),
and `ADMIN_EMAIL` / `ADMIN_PASSWORD` to choose the first admin login yourself.

Everything the site stores lives in the `data/` folder: `db.json` (content, accounts,
submissions) and `uploads/` (pictures). Back up that folder to back up the site. The admin
page can also download a backup of the content.

For a public site, run it behind HTTPS (most hosts do this for you); session cookies are
marked secure automatically when the host says the visit is HTTPS.

## What the admin can do (at /admin/)

- **Pins / Boards**: show or hide anything, edit it, upload pictures, delete.
- **Add many**: upload many pictures at once (each becomes a pin), or paste a list
  (`Title | picture address | topic | link | description`, one per line).
- **Review queue**: approve (optionally fixing the title or topic) or decline ideas shared
  by visitors, with an optional reason they will see.
- **Page sections, Feed rules, Site & settings**: headings, which sections show, topics in
  the home feed, blocked words, site name, password, backups.

## Curators (at /curator/)

Curators are trusted grown-ups who add the tiles kids see. The admin makes each curator a
login under **Admin → Curators** (name and email); the page shows a starting password once,
to pass on in person or by text. Curators choose their own password the first time they log in.

On the curator page they can:

- **Add tiles**: choose or drop many pictures at once (or paste picture web addresses), give
  each a title and topic, optionally a board, description and link, then add them all.
  Pictures are shrunk in the browser (which also removes GPS and camera data) and stored on
  this server under `data/uploads/`; web pictures are copied here too, so nothing can change
  after it was added.
- **Tiles**: see their own tiles, every curator's, or all of them; hide, edit or delete their own.
- **Topics & boards**: add topics and make boards; tiles added to a board appear on its page.
- **What's not allowed**: the built-in content bans and the admin's extra blocked words.

Every tile is checked by `server/content-bans.js` (drugs and smoking, alcohol, eating
disorders and extreme dieting, sexual content, violence and weapons, self-harm, gambling,
hate). The list is built in and can't be switched off; a match is refused with the reason,
and the admin's **Feed rules → Blocked words** apply as well. Curator tiles that pass go live
right away; the admin can hide or edit any of them. The filter reads words only, so curators
are asked to look at every picture themselves. Refused attempts show up in the admin's
**Recent curator activity** list. Who added a tile is kept on the server, never sent to visitors.

`npm run test:curator` checks all of this against a throwaway database.

## AI assistant access (MCP)

The server has a built-in Model Context Protocol endpoint at `/mcp` so an AI assistant can
run the site as its admin: list, add, edit, show/hide and delete pins (including many at
once), upload pictures, manage boards, edit page headings and sections, change settings and
feed rules, approve or decline shared ideas, and export or load backups. It cannot change
the admin password or manage its own keys.

1. On the admin page, open **Site & settings → AI assistant access**, name a key and
   create it. Copy it: it is shown once.
2. Connect your assistant:
   - Claude Code:
     `claude mcp add --transport http mosaic-admin https://YOUR-SITE/mcp --header "Authorization: Bearer YOUR-KEY"`
   - Any app that supports remote MCP servers: address `https://YOUR-SITE/mcp`, header
     `Authorization: Bearer YOUR-KEY`.
   - Apps that only start local programs (stdio): run `node server/mcp-stdio.mjs` with
     `MOSAIC_URL=https://YOUR-SITE` and `MOSAIC_KEY=YOUR-KEY` set. For example, in a
     desktop app's MCP settings:
     ```json
     { "mosaic-admin": { "command": "node", "args": ["/path/to/app/server/mcp-stdio.mjs"],
       "env": { "MOSAIC_URL": "https://YOUR-SITE", "MOSAIC_KEY": "YOUR-KEY" } } }
     ```
### Kid-safety tools

Mosaic is meant for children, so the assistant also has:

- `safety_scan`: read-only check that lists pins, boards and waiting ideas with blocked
  words, links to sites not on the allowed list, or topics outside the kid topics.
- `apply_kid_safe_preset`: starter blocked words, kid topics for Explore and the home feed,
  and hides (never deletes) pins outside those topics. It previews by default; it only
  changes anything with `apply: true`.
- `get_activity_log`: recent assistant actions and recently reviewed ideas.
- `list_submissions` marks each waiting idea with `safety_flags`.

The rules are enforced by the server for everything visitors receive: blocked words match
whole words ("hat" does not hide "hats"), and when **Feed rules → Allowed link sites** has
entries, pin links to any other site are removed.

3. Every action the assistant takes appears under **Recent assistant actions**. Revoke a
   key there to cut it off immediately. Keys are stored only as fingerprints (hashes).

## Without the server

`npm run build` alone makes plain pages in `dist/` that work on any static host, using
`public/content.json`. In that mode accounts are kept only in each visitor's browser,
sharing ideas is off, and the admin publishes by downloading the content file and
replacing `content.json`.

## Checks

`npm run test:server` starts the server with a throwaway database, tests sign-up, log-in,
saving, uploads, submissions, approval, rejection, admin saving, bulk import and password
changes, then stops.
