# United Pentecostal Church of Kenora – website

Static site (zero dependencies, `node build.js`) edited by the church through **Decap CMS at `/admin`**.
Content lives in `content/` (JSON + Markdown); photos upload to `src/images/uploads/`. Every CMS save is a git commit, which makes Netlify rebuild automatically (about 1 minute).

## Login approach (and why)
Netlify's docs mark **Git Gateway as deprecated** (still works, but new setups are discouraged and bugs are no longer fixed). Netlify Identity itself was reinstated in Feb 2026, but Decap needs Git Gateway to use it. So this site uses the currently recommended **Decap `github` backend with Netlify's built-in GitHub OAuth provider**. Editors sign in with a GitHub account that has write access to the repo. No servers to run.
(Fallback if the church refuses a GitHub account: Identity + Git Gateway still works today – change `backend:` to `name: git-gateway` and add `<script src="https://identity.netlify.com/v1/netlify-identity-widget.js">` to `src/admin/index.html`. Not recommended.)

## Setup steps (about 15 minutes, owner does once)
1. **Create a GitHub repo** (e.g. `upc-kenora-site`, private is fine) under the owner's GitHub account, then from this folder:
   `git remote add origin git@github.com:OWNER/upc-kenora-site.git && git push -u origin main`
2. **Edit `src/admin/config.yml`**: set `backend.repo` to `OWNER/upc-kenora-site`, and `site_url`/`display_url` to the live URL. Commit and push.
3. **Netlify** (account adamakmartens@gmail.com): *Add new project → Import from Git → pick the repo*. Settings are read from `netlify.toml` (build `node build.js`, publish `public`). Deploy.
4. **Create a GitHub OAuth App**: GitHub → Settings → Developer settings → OAuth Apps → New. Homepage URL = site URL; Authorization callback URL = `https://api.netlify.com/auth/done`. Copy the Client ID and generate a Client Secret.
5. **Netlify → Project configuration → Access & security → OAuth → Install provider → GitHub**, paste the Client ID and Secret.
6. **Give the church an editor login**: the church creates (or uses) a free GitHub account with `upckenora@gmail.com`, then on the repo go to *Settings → Collaborators → Add people* and invite that account with **Write** access; they accept the email invite. (If the repo is under an org, use an org member with write permission.)
7. **Contact form emails**: after the first deploy, Netlify → *Forms* → *Form notifications → Add notification → Email notification*, form **contact**, send to `upckenora@gmail.com`. Also enable spam filtering if desired.
8. Test: open `https://SITE/admin/`, click **Login with GitHub**, edit something, **Publish**; the live site updates after the rebuild.

## What the church can edit at /admin
- **Site Text & Settings**: header/hero (+ optional hero photo), contact details, Facebook link, footer text and the "Website by Template House" credit (text + link), Service Times, Special Events section text, About Us (text + optional photo), Giving, Contact Us.
- **Special Events**: add / edit / delete with title, date & time, description, optional picture. The seeded event "Your next event here" is a marked sample: open Special Events → delete it. Past events (over 1 day old) disappear from the site automatically on the next rebuild.
- **Photo Gallery**: add photos from the computer or phone, with captions; reorder or delete.

## Local preview
`node build.js` then serve `public/` (e.g. `python3 -m http.server --directory public`). To test the CMS locally, uncomment `local_backend: true` in `config.yml`, run `npx decap-server`, and open `/admin/`.

## Notes
- Hero uses a colour gradient. To use a building photo, upload it in /admin → Header, Hero… → Hero Background Photo.
- Phone tap-to-call number is stored separately (`+18074672876`) from the displayed number.
- Embedded map uses a Google Maps embed URL for the address.
