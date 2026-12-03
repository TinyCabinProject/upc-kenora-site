# United Pentecostal Church of Kenora – website

Static site (zero dependencies, `node build.js`) edited by the church through **Decap CMS at `/admin`**.
Content lives in `content/` (JSON + Markdown); photos upload to `src/images/uploads/`. Every CMS save is a git commit, which makes Netlify rebuild automatically (about 1 minute).

Planned live URL: **https://upckenora.netlify.app** (availability could not be checked before first deploy; if the name is taken, pick another and update `site_url` and `display_url` in `src/admin/config.yml`).

GitHub repo (public): **https://github.com/TinyCabinProject/upc-kenora-site**

## How editors log in (and why)

The site uses **Netlify Identity + Git Gateway**. Church editors sign in at `/admin` with an email and password. They do not need a GitHub account, and they never see the repository.

Git Gateway is **deprecated for new setups**: existing configurations keep working, Netlify still fixes major security issues, but it will not fix functional bugs. We still chose it because:

- The church’s editor is `upckenora@gmail.com`. An email invite and a password is much easier than making them a GitHub account with write access to the repo.
- The alternative (Decap’s `github` backend + a GitHub OAuth App) needs a GitHub OAuth App at github.com/settings/developers, and every editor must have GitHub write access. That is the more “future-proof” option if Git Gateway later stops working.

If you ever have to switch: change `backend.name` in `src/admin/config.yml` to `github`, set `repo: TinyCabinProject/upc-kenora-site`, add a GitHub OAuth App (callback `https://api.netlify.com/auth/done`), and install that app as a provider under Netlify → Access & security → OAuth.

## Setup — exact next steps

The site is in GitHub but is **not yet deployed**. The box’s Netlify CLI is signed in as other Adam accounts (`adam@calvarykenora.ca`, `office@calvarykenora.ca`, `agapeoutreachkenora@gmail.com`), **not** `adamakmartens@gmail.com` / team `adamakmartens`. Do not deploy from those accounts.

github.com web pages are blocked from the box IP (DataDome), so anything that redirects to GitHub to authorize the Netlify GitHub App has to be done on Adam’s phone (or any other network). The API and `git push` from the box already work.

### (a) In the box browser, on app.netlify.com

You should already be signed in as `adamakmartens@gmail.com`. You can start the import, but you will likely get stuck when Netlify asks you to authorize the GitHub App on github.com.

1. Open [app.netlify.com](https://app.netlify.com) and confirm you are on team **adamakmartens**.
2. **Add new project → Import an existing project → GitHub**.
3. If GitHub authorization opens and is blocked, stop and do section (b) on the phone. Do not try to work around the github.com block.
4. If authorization somehow already exists, choose repo **TinyCabinProject/upc-kenora-site**. Build settings come from `netlify.toml` (`node build.js`, publish `public`). Site name: `upckenora` (so the URL is `upckenora.netlify.app`). Deploy.
5. After the first deploy, skip to “Finish Identity, Git Gateway, and the contact form” below — that part can be done in the box browser because it stays on app.netlify.com.

### (b) Adam on his phone (the short path; do this if (a) is blocked)

On a phone that can reach github.com, signed in to Netlify as **adamakmartens@gmail.com** and to GitHub as **TinyCabinProject**:

1. Open [app.netlify.com](https://app.netlify.com) → **Add new project → Import an existing project → GitHub**.
2. When GitHub asks, install or authorize the **Netlify** GitHub App on the **TinyCabinProject** account, and allow at least the **upc-kenora-site** repo (All repositories is also fine).
3. Select **TinyCabinProject/upc-kenora-site**. Confirm:
   - Branch: `main`
   - Build command: `node build.js`
   - Publish directory: `public`
   - Site name: `upckenora` (if taken, use another name and tell us so `config.yml` can be updated)
4. Click **Deploy**. Wait until the site is live at https://upckenora.netlify.app (or the name you chose).
5. You can stop here and let the box browser finish the Identity steps, or continue on the phone with the section below.

Optional instead of the import UI: open a **Netlify CLI login** URL from the box (`netlify login --new` for `adamakmartens@gmail.com`). After that, the box can create the site and link the repo from the shell. You would still need to authorize the Netlify GitHub App on the phone the first time a repo is connected.

### Finish Identity, Git Gateway, and the contact form

Do this in the box browser (app.netlify.com) or on the phone, on the new site:

1. **Project configuration → Identity → Enable Identity**.
2. **Identity → Services → Git Gateway → Enable Git Gateway**. If it asks for a GitHub token, generate or authorize it on the phone (that step hits github.com). Leave Roles blank so every invited Identity user can edit.
3. **Identity → Invitations** (or Identity users → Invite): invite **upckenora@gmail.com**. Optional: also invite `adamakmartens@gmail.com` so Adam can test. The invite email links back to the live site; the Identity widget on the homepage lets them set a password, then sends them to `/admin`.
4. **Forms → Form notifications → Add notification → Email notification**: form name **contact**, send to **upckenora@gmail.com**.
5. Open https://upckenora.netlify.app/admin/, sign in, edit a line of text, and **Publish**. The live site should update after the rebuild (about a minute). Then delete or replace the sample event “Your next event here”.

## What the church can edit at /admin

- **Homepage Sections**: add, remove, or drag to **reorder whole sections** of the homepage. Block types are Hero, Text (heading, writing, optional photo on the left or right), Service Times, Special Events (lists events from the Special Events collection), Photo Gallery (lists photos from the Photo Gallery collection), About / Pastor, Giving, Contact Form, Visit / Map, YouTube Video, Facebook Feed, Call to Action, and Cards Grid. Each block has an optional **Menu label** — fill it in to show that section in the top menu, or leave it blank to keep it off the menu. To remove the Photo Gallery from the homepage (or any other section), sign in at `/admin/`, open **Homepage Sections**, delete that block from the list, and Publish. The photos themselves stay in Photo Gallery if you want to add the section back later.
- **Site Text & Settings**: church name, address, phone, email, Facebook, footer text, the “Website by Template House” credit, and the discreet footer **Church Login** label. Changing the street address also updates the Visit Us map and the Get directions link.
- **Pages**: add, edit, or delete full pages (for example Ministries, Youth, or Sunday School). Each page can have a title, optional URL slug, a cover photo, written content, a picture gallery, and the **same optional section blocks** as the homepage. Tick **Show in the top menu** and set **Menu order** to control the navigation. The seeded **Ministries** page is a marked sample — open Pages and delete or replace it.
- **Special Events**: add / edit / delete with title, date & time, description, and an optional picture. The seeded event “Your next event here” is a marked sample — open Special Events and delete it. Past events (over 1 day old) drop off the site on the next rebuild.
- **Photo Gallery**: add photos from a computer or phone, with captions; reorder or delete. This collection only stores the pictures. To take the gallery *section* off the public homepage, remove the Photo Gallery block under **Homepage Sections** as described above — you do not have to delete the photos.

### How to add a page

1. Sign in at `/admin/` (use the Church Login link in the footer, or go to `/admin/` directly).
2. Open **Pages** → **New Page**.
3. Enter a title. Optionally set a URL slug (for example `youth` becomes `/youth/`). If you leave the slug blank, the title is used.
4. Write the page in the content box. You can add headings, lists, links, and photos there. Optionally add a cover photo and a picture gallery.
5. Leave **Show in the top menu** on if you want a link in the header. **Menu order** controls where it sits among your custom pages (lower numbers first).
6. Click **Publish**. The live site updates after the rebuild (about a minute).

## Local preview

`node build.js` then serve `public/` (for example `python3 -m http.server --directory public`). To test the CMS locally, uncomment `local_backend: true` in `config.yml`, run `npx decap-server`, and open `/admin/`.

## Notes

- The hero uses a photo of the church building (with a dark burgundy overlay so the text stays readable). Replace it in /admin → Homepage Sections → Hero → Background photo.
- The tap-to-call number is stored separately (`+18074672876`) from the displayed number.
- The Visit Us map and Get directions link are built automatically from the church address in Site Text & Settings. Change the address there and both update on the next publish.
- A discreet Church Login link in the footer goes to `/admin/`. Its label is editable in Church Details & Footer. Invite both `upckenora@gmail.com` and `adamakmartens@gmail.com` as Identity users so the church and Adam can sign in.
- Netlify injects a “Powered by Netlify” badge (`#nl-badge-frame`, from `/.netlify/scripts/hud?variant=public`) on this Free-plan site. The site hides that frame with CSS and a small script. To turn the badge off in Netlify (no redeploy needed, but the setting may be locked on the Free plan until the project is on Personal or Pro): **Project configuration → General → Powered by Netlify badge**, then turn it off and save. The Identity sign-in modal’s “Coded by Netlify” logo is also hidden.

## Church Login (staff portal, Dec 2026)

A simple copy of Calvary's staff portal, made for UPC. The footer "Church Login" link goes to `/staff-login/`.

- `/staff-login/` (static, `src/staff-login/index.html`): "Sign in with Google" (Google Identity Services). The client ID comes from `GET /api/staff/config` (Netlify env `GOOGLE_CLIENT_ID`). Until `GOOGLE_CLIENT_ID` and `SESSION_SECRET` are set, it says "Sign-in is being set up." Unknown Google accounts can **Request access**.
- `/staff/`: the dashboard, served only to signed-in staff by `netlify/functions/staff-page.mjs` (template `netlify/staff/templates/portal.html`). Panels: **Show on website** (tick sections/pages on or off, reorder, add Events / Gallery / Recent Messages), Church details and service times, Welcome / About / Giving, Special events, Photo gallery, Pages, Recent Messages (Facebook Page), and **Manage staff** (admins: approve requests, tick what each person can change).
- API: `netlify/functions/staff-api.mjs` (`/api/staff/*`), `content-api.mjs` (`GET` public / `POST {editor,data}` with session + permission), `images.mjs` (`/api/images`, uploads stored in Netlify Blobs `site-images`).
- Live pages: `netlify/functions/site.mjs` renders `/` and `/<page>/` with `lib/render.mjs` from the repo content (seed, written by `build.js` to `netlify/generated/`) plus portal edits (Netlify Blobs store `site-content`, one key per area: site, homepage, events, gallery, pages). Edits are live immediately, no commit or rebuild. If Blobs is unreachable the seed is shown.
- Staff list + requests: Blobs store `staff-portal`, keys `staff` and `requests`. Seed: `netlify/staff/data/staff.json` (adam@calvarykenora.ca and upckenora@gmail.com, both admins).
- Env (Netlify project `upckenora`): `GOOGLE_CLIENT_ID`, `SESSION_SECRET` (secret, 32+ chars; changing it signs everyone out). Optional: `RESEND_API_KEY` + `STAFF_FROM_EMAIL` (an address on a domain verified in Resend) turn on "Email me a sign-in link"; hidden otherwise.
- `/admin` (Decap CMS) still works as a fallback but is no longer linked. Once an area has been saved in the Church Login, the Church Login copy wins for that area and Decap edits to it no longer show.
- Tests: `npm install && npm test`.
