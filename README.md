# Mosaic

A kid-safe, invite-only place for kids to collect and share picture ideas ("tiles").
Grown-ups decide what appears: every tile a kid adds is checked by a content filter and
then by a person before anyone else can see it, and parents can see everything their
kids do.

## First-timers: the guide (/guide/)

`/guide/` is a public page that walks a new family, kid or curator through Mosaic and ends
at **Ready to join?**. Invite links from Admin → Families open it with the invite code
(`/guide/?code=...`), and its **Set up my family** buttons carry the code on to `/join/`.
The log-in page links to it ("New to Mosaic? See how it works"), and signed-in people reach it
from the **Help** button (the question mark in the side or bottom bar, and on the curator page).
It shows no tiles and calls no private API. Its artwork (`public/guide/hero.webp`) was made in
Tesseract; the editable project is kept outside the repo.

## Accounts

- **Admin**: runs the site at `/admin/`.
- **Parents** can only join with an invite code from the admin (Admin → **Families** →
  Make invite, then send the link). Each parent has their own email + password login.
- **Kids** get their accounts from their parent at `/family/`: a username and password,
  no email. A parent can see every tile their kid saved or shared (including ones that
  weren't approved) and a log of their activity, change their password, or pause them.
- Nothing is shown to anyone who isn't logged in; there is no open sign-up.
- **Forgotten passwords**: a parent uses "reset it here" on the login card (`/reset/`) and
  gets a one-time link by email (works for an hour; only the newest link counts; using it
  signs them out everywhere else and sends a "password changed" email). The form gives the
  same answer for any email, so it can't reveal who has an account. Kids can't reset their
  own password; their parent changes it at `/family/`. If email isn't set up, or a parent
  can't get the email, the admin can make a 24-hour reset link under Families and pass it on.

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
`ADMIN_EMAIL` / `ADMIN_PASSWORD` to choose the first admin login yourself, and `TRUST_PROXY`
(the number of proxies in front of Mosaic, e.g. `1` on Render; default `0`) so the login lockout
counts each visitor separately instead of everyone behind the host's proxy together.

Everything the site stores lives in the `data/` folder: `db.json` (content, accounts,
submissions) and `uploads/` (pictures). Back up that folder to back up the site. The admin
page can also download a backup of the content.

For a public site, run it behind HTTPS (most hosts do this for you); session cookies are
marked secure automatically when the host says the visit is HTTPS.

## What the admin can do (at /admin/)

- **Families**: invite parents, see every family, pause an account.
- **Pins / Boards**: show or hide anything, edit it, upload pictures, delete.
- **Tile totals** (top of the Tiles tab): how many tiles are live, waiting for review, and held
  by the word filter or picture check. The server also logs a `Tile counts:` line when it
  starts and once a day.
- **Add many**: upload many pictures at once (each becomes a pin), or paste a list
  (`Title | picture address | topic | link | description`, one per line).
- **Review queue**: approve (optionally fixing the title or topic) or decline tiles shared
  by kids, with an optional reason they will see.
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

## Checks

`npm run test:server` starts the server with a throwaway database and tests invites,
parent and kid accounts, the parent's view, sign-in-only content, saving, uploads, the
content filter, review, picture copying, link rules, admin saving and the MCP tools,
then stops.

## Hosting on Render (beta)

`render.yaml` describes one Starter web service with a 1 GB disk mounted at `/var/data` (the database, pictures and backups live there).

1. In Render, choose **New → Blueprint** and pick this repository. Pushes to `main` deploy automatically.
2. The admin login is `admin@mosaic.local` with a password Render generates: find `ADMIN_PASSWORD` on the service's **Environment** page. It's only used the first time Mosaic starts; change it afterwards under **Site & settings**.
3. Optional: add `ANTHROPIC_API_KEY` on the Environment page to turn on the picture check.
   Optional: add `RESEND_API_KEY` and `MAIL_FROM` (for example `Mosaic <hello@yourdomain.com>`,
   on a domain verified at [resend.com](https://resend.com); the free plan covers 3,000 emails
   a month) to turn on password reset emails. Render supplies the site's address
   (`RENDER_EXTERNAL_URL`); set `PUBLIC_URL` to use a different one.
4. The health check is `/api/health`.

Backups: once a day Mosaic copies its database to `/var/data/backups/db-YYYY-MM-DD.json` and keeps the last 14.

## Seeding content: the Import inbox

Curators (and the admin) bring content in on the curator page under **Import inbox**:

- **A Pinterest board:** paste a public board's address. Mosaic reads the feed Pinterest publishes for that board (its newest pins, about 25); it never reads Pinterest's web pages.
- **The Add to Mosaic button:** a bookmark for the browser's bookmarks bar. On any web page it gathers the big pictures and opens them on the curator page to pick from.
- **Picture files or picture addresses.**

Every picture is copied onto Mosaic, duplicates are skipped, the word filter reads its title, and (when `ANTHROPIC_API_KEY` is set) the picture check looks at the picture itself. Nothing reaches kids until a curator approves it; pictures held back by either check can only be approved by the admin. The picture check also runs on tiles kids share, and the admin sees its result in the review queue.

## Feedback during the beta

Everyone who's signed in has a **Tell us** button (the speech bubble in the side or bottom bar, and on the curator page). Notes land in **Admin → Feedback**.

## Tests

`npm test` runs all server checks (`test:server`, `test:curator`, `test:beta`, `test:inbox`, `test:boards`, `test:lockout`, `test:reset`).
