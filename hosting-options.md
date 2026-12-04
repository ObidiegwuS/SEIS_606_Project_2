# GuessMoji (Claude build) – Hosting Options

**Status:** Uchenna chose **Render's free tier** on December 4, 2026, keeping SQLite with Litestream backups to Backblaze B2 (no database rewrite) and sending email through Brevo's HTTPS API, because Render's free tier blocks SMTP. The configuration is on branch `render-hosting`; see `guessmoji-claude/DEPLOY.md`. **Live since December 4, 2026 at <https://guessmoji-4zrj.onrender.com>.** Deploying still needs Ezana's approval (AGENTS.md §3).
**Date:** December 4, 2026

## Problem

The public demo at `https://neutron-kissable-sketch.ngrok-free.dev` goes offline whenever Uchenna's computer is shut down.

## Root cause

The whole application runs on Uchenna's Mac. `guessmoji-claude/scripts/public-demo.sh` installs three macOS background services:

| Service | What it does |
| --- | --- |
| `com.guessmoji.server` | Runs `next start` on the Mac at `127.0.0.1:3000` |
| `com.guessmoji.tunnel` | Runs ngrok, which forwards the public URL to that local server |
| `com.guessmoji.awake` | Stops the Mac sleeping |

The database is also on the Mac: a SQLite file at `guessmoji-claude/data/guessmoji.db`, opened with Node's built-in `node:sqlite`.

ngrok is only a tunnel. When the Mac is off, there is no server at the other end, so visitors get ngrok's error page. Restarting ngrok or changing the URL can't fix this. The server and the database both have to move to a machine that is always on.

## What limits our choices

- **The database is a file on disk.** Serverless hosts (Vercel, Netlify, Render's free tier) give each run a temporary disk that is wiped on restart or redeploy. All accounts and scores would be lost. We need either a host with a **persistent disk** or a **hosted database**.
- **Node 22.13 or later** is required, because the app uses `node:sqlite`.
- **Secrets stay out of GitHub.** The SMTP settings in `.env.local` would be stored as the host's encrypted secrets or environment variables, never committed.
- **`APP_URL` must change** to the new address, otherwise the links in verification and password-reset emails would point at the old ngrok URL.
- **Existing data can be kept.** We copy the current database file (backed up first) to the new host, so existing accounts, scores and progress carry over.

## Options

The prices below are approximate. Check each provider's current pricing page before deciding.

| | A. Fly.io + volume | B. Railway + volume | C. Render (free) + Turso |
| --- | --- | --- | --- |
| Code changes | None. Add `Dockerfile` and `fly.toml` | None. Add a build/start config | **Large.** Rewrite every database call for Turso's async client |
| Database | Same SQLite file on a persistent volume | Same SQLite file on a persistent volume | Hosted libSQL (Turso), free tier |
| Always on | Yes | Yes | No. Sleeps after about 15 minutes idle; first visit takes about 1 minute |
| Cost | About $3–5/month, card required | About $5/month (Hobby plan), card required | $0 |
| Deploys | `fly deploy` from a laptop, or a GitHub Action | Automatic on every push to a chosen branch | Automatic on push |
| Permanent URL | `<name>.fly.dev` (custom domain possible) | `<name>.up.railway.app` (custom domain possible) | `<name>.onrender.com` |
| Risk to the bake-off | Low | Low | Medium. A large change late in the project, and it needs re-testing against all 20 acceptance tests |

**Recommendation:** Option A or B. Both keep the app exactly as tested (119 unit tests and 93 end-to-end tests) and carry the existing data over. A is slightly cheaper. B is easier to keep updated because it deploys from GitHub.

## Steps once a choice is approved

1. The account owner creates the hosting account and logs in. Claude cannot do this.
2. Claude adds the deployment config (for example a `Dockerfile` and the host's config file) on a separate branch.
3. Store `APP_URL`, `SMTP_*` and `DATABASE_PATH` (pointing at the volume) as host secrets.
4. Back up the current database with `VACUUM INTO` and upload it to the volume.
5. Deploy, then test from a separate device: register, verify, log in, play each difficulty, check scores persist, refresh a category, check a logged-out user can't reach private pages, log out.
6. Shut the Mac down and confirm the site still works.
7. Stop the local services with `scripts/public-demo.sh uninstall` and give everyone the new URL.
8. **Ongoing:** deploy after each approved merge to `main`. Data lives on the host volume, so back it up periodically.
