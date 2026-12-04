# Deploying GuessMoji (Claude build) to Render's free tier

The app runs in the cloud and no longer depends on Uchenna's Mac being switched on.

**Live:** <https://guessmoji-4zrj.onrender.com>. Deployed from branch `render-hosting` on
December 4, 2026. Tested: existing data carried over, sign-up email arrives (in spam), points
survive a restart, and the site works with the Mac shut down.

## How it fits together

| Piece | Service (free plan) | Why |
| --- | --- | --- |
| Web server | **Render** web service (Docker), defined in `render.yaml` at the repo root | Runs `next start` on an always-available host with a permanent `https://<name>.onrender.com` URL |
| Database | SQLite, as before, plus **Litestream** streaming it to a **Backblaze B2** bucket | Render's free disk is wiped on every restart. Litestream restores the database when the server starts and copies each change to B2 about once a second. |
| Email | **Brevo** HTTPS API (`BREVO_API_KEY`) | Render's free tier blocks outgoing SMTP (ports 25, 465 and 587), so Gmail SMTP can't be used there |

**Limits of the free tier:**
- The server sleeps after 15 minutes with no visitors. The next visit takes about a minute while it wakes up and restores the database.
- Render allows 750 free hours a month per workspace.
- If the server is stopped suddenly, the last second or so of changes could be lost.

The secrets (B2 keys, Brevo key) live only in Render's dashboard and in a git-ignored local file. Never commit them.

## First-time setup

The account owner must do steps 1–3 and 6; they need your own logins.

1. **Backblaze B2** (free up to 10 GB) at backblaze.com:
   1. Create a **private** bucket, for example `guessmoji-db-<something-unique>`.
   2. Note its endpoint from the bucket page, for example `s3.us-west-004.backblazeb2.com`. The region is the middle part, for example `us-west-004`.
   3. Under *Application Keys*, create a key limited to that bucket with read and write access. Note the **keyID** and **applicationKey**. B2 shows the key only once.
2. **Brevo** (free plan) at brevo.com:
   1. Add and verify a sender email address under *Senders*.
   2. Create an API key under *SMTP & API → API keys*.
   - Mail sent "from" a Gmail address through Brevo may land in spam. Tell testers to check their spam folder, or use a sender on a domain you control.
3. **Render** (free account) at render.com:
   1. Connect GitHub.
   2. Choose *New → Blueprint* and select this repo and the branch to deploy. Use `main` once the deployment branch is merged.
   3. Fill in the secret values it asks for:

| Variable | Value |
| --- | --- |
| `APP_URL` | The service URL Render shows, for example `https://guessmoji.onrender.com`. If unknown, enter a placeholder and fix it after the first deploy. |
| `LITESTREAM_BUCKET`, `LITESTREAM_ENDPOINT`, `LITESTREAM_REGION` | From step 1 |
| `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY` | B2 keyID and applicationKey |
| `BREVO_API_KEY` | From step 2 |
| `MAIL_FROM` | For example `GuessMoji <your-verified-sender@example.com>` |

4. **Move the existing data.** Do this before the first deploy, or with the Render service suspended.
   1. Stop the Mac demo so no more games are played there: `scripts/public-demo.sh uninstall`.
   2. Put the five `LITESTREAM_*` values in `guessmoji-claude/.env.deploy.local`. That file is git-ignored.
   3. Install `litestream`, then run `scripts/seed-cloud-db.sh`.
   - The script takes a consistent snapshot of `data/guessmoji.db`, keeps a copy in `data/backups/`, and uploads it to B2.
5. **Deploy.** Render builds the Dockerfile and starts the app. The log should show `render-start: restoring database …`.
6. **Test from a different device**, for example a phone on mobile data:
   1. Register and confirm the verification email arrives.
   2. Log in with an existing account and check that its score carried over.
   3. Play a level, refresh a category, and log out.
   4. Check that `/home` redirects to login when logged out.
   5. Then **shut the Mac down** and check the site again.
   6. Finally, trigger a manual deploy (which restarts the server) and confirm the data is still there.

## Updating the app

- Merge approved changes into the deployed branch. Render redeploys on each commit (`autoDeployTrigger: commit`). Each deploy restores the database from B2, so no data is lost.
- Watch the deploy in Render's dashboard under *Events* and *Logs*.
- To change a secret, edit it under *Environment* on Render. Saving it redeploys the service.

## Backups and recovery

- B2 holds the live replica. For an extra copy, download a restore to your machine with `litestream restore -config litestream.yml -o restored.db "$DATABASE_PATH"`, with the `.env.deploy.local` values exported.
- If the service fails to start with `… is not set; refusing to start`, a `LITESTREAM_*` value is missing on Render. This check exists so the app never runs without backups.

## Local development

Nothing changes locally. `npm run dev` and the tests use the local SQLite file and print emails to the console. The Mac/ngrok demo (`scripts/public-demo.sh`) still works if it's needed again, but don't run it and Render against the same data at the same time.
