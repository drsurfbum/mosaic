# Mosaic

A kid-safe, invite-only place for kids to collect and share picture ideas ("tiles").
Grown-ups decide what appears: every tile a kid adds is checked by a content filter and
then by a person before anyone else can see it, and parents can see everything their
kids do.

## Accounts

- **Admin**: runs the site at `/admin/`.
- **Parents** can only join with an invite code from the admin (Admin → **Families** →
  Make invite, then send the link). Each parent has their own email + password login.
- **Kids** get their accounts from their parent at `/family/`: a username and password,
  no email. A parent can see every tile their kid saved or shared (including ones that
  weren't approved) and a log of their activity, change their password, or pause them.
- Nothing is shown to anyone who isn't logged in; there is no open sign-up.

## How a kid's tile gets approved

1. The kid uploads a picture (web addresses aren't accepted from kids) and gives it a title.
2. The content filter (`server/content-bans.js` plus the admin's blocked words) turns down
   tiles about drugs, alcohol, eating disorders, sexual content, violence, self-harm,
   gambling or hate at once, and tells the kid why in kid-friendly words.
3. Everything else waits in **Review queue**. Only the kid, their parent and the admin can
   see it until a person approves it. The admin can also approve a tile the filter got wrong.

Kids are only ever sent pictures stored on this server (pictures from other websites are
copied here first), and links only show if their site is on **Feed rules → Allowed link
sites**.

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

- **Families**: invite parents, see every family, pause an account.
- **Pins / Boards**: show or hide anything, edit it, upload pictures, delete.
- **Add many**: upload many pictures at once (each becomes a pin), or paste a list
  (`Title | picture address | topic | link | description`, one per line).
- **Review queue**: approve (optionally fixing the title or topic) or decline tiles shared
  by kids, with an optional reason they will see.
- **Page sections, Feed rules, Site & settings**: headings, which sections show, topics in
  the home feed, blocked words, site name, password, backups.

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

## Checks

`npm run test:server` starts the server with a throwaway database and tests invites,
parent and kid accounts, the parent's view, sign-in-only content, saving, uploads, the
content filter, review, picture copying, link rules, admin saving and the MCP tools,
then stops.
