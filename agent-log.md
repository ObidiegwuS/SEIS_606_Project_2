# GuessMoji – Agent Log

**Project:** GuessMoji, SEIS 606 Project 2
**Last updated:** December 13, 2026

AGENTS.md §10 says this log records:
- important tasks given to AI agents
- mistakes or unexpected behavior
- how we found the problems
- the corrections we made
- lessons learned, which we write in our own words

**How this draft was made:** Claude Code drafted the factual entries in Part A from the git history, the CI runs and its own session records. The **Reflection** sections are left for each team member to write in their own words, as AGENTS.md requires. Entries before December 2 are not included because no session records were available for them. Add them if you have notes.

---

## Part A – Uchenna's build (Claude Code, Claude Opus)

### A1. Important tasks given to the agent

| Date | Task | Result | Commit / branch |
|---|---|---|---|
| Dec 2, 2026 | Add CI that runs the tests on every pull request and every push to `main` | Two GitHub Actions jobs: typecheck and unit tests, and Playwright acceptance tests | `b931cc2`, `b8e4a4a` |
| Dec 3, 2026 | Make the GuessMoji logo return to the Home Screen without logging the user out | Logo links to `/home` with the label "Return Home" | `51a5915` Home Screen Update |
| Dec 3, 2026 | Add Easy, Medium and Hard levels with 10 unique puzzles each, a final score, and replay | Difficulty screen, 20 new puzzles per category, results screen, replay without duplicate points; spec and contract v0.5 drafts | `89c6f06` |
| Dec 3, 2026 | Add a refresh button per category, with confirmation, that fully resets only that category | Refresh button, confirmation dialog, server-side reset and reshuffle; spec and contract v0.6 drafts | `3763ef2` Refresh Button Added |
| Dec 4, 2026 | Stop test runs from overwriting the live demo's build | Acceptance tests now build into `.next-e2e` | `13f23e3` Game Spec Update |
| Dec 4, 2026 | Prepare the "Peer Review Stage" pull request | Pull request #5, merged to `main` by the team | PR #5 |
| Dec 4, 2026 | Keep the website online when the host computer is off | Analysis of options; the team chose Render's free tier. The SQLite database is backed up to Backblaze B2 with Litestream, and email goes through Brevo. | `b9ba6f1`, `3297c79` (`render-hosting`) |
| Dec 12, 2026 | Add a "Reveal answer" button after a wrong answer; no points until the category is refreshed | Reveal with a confirmation warning, enforced on the server; spec and contract v0.7 drafts | `27cc3bb` Added Reveal button |
| Dec 12, 2026 | Let players review their answers after finishing a level | "Review answers" screen with each puzzle's result, the player's answers, and a jump back to unsolved puzzles | `6616ad8` Added Review Answer Button |
| Dec 12, 2026 | Deploy the reveal and review features | Merged into `render-hosting`, retested, and verified live | `0f9bb7e` |
| Dec 13, 2026 | Write the test log and agent log; open a pull request to `main` | This file, `test-log.md`, and a pull request | `uchenna-guessmoji-bulid` |

### A2. Mistakes and unexpected behavior

| # | Date | What went wrong | How it was found | Correction |
|---|---|---|---|---|
| 1 | Dec 2–3 | The first CI run failed. The puzzle data files were never committed because a `.gitignore` rule hid them. The app worked locally but not on a clean checkout. | CI run [47005747591](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/47005747591) failed at typecheck and acceptance tests | Committed the puzzle files and fixed the ignore rule (`b8e4a4a`); the next CI run passed |
| 2 | Dec 3 | After "Replay level", the cursor did not return to the answer box, because the puzzle number had not changed. | An acceptance test written for replay | Added a round counter so focus moves on every new round |
| 3 | Dec 3 | The agent's own refresh acceptance test tried to answer a second puzzle without clicking "Next" first. | The test failed on its first run | Fixed the test (added the "Next puzzle →" click); the app was correct |
| 4 | Dec 3–4 | Running the acceptance tests rebuilt the app into the same `.next` folder the live demo server used, so testing could replace the live site's files. | Noticed while preparing the live demo update | Tests now build into a separate `.next-e2e` folder (`13f23e3`) |
| 5 | Dec 3 | A pre-existing flaky test ("04 password shorter than 7 characters") failed with `no such table: users`. | Full test runs | Confirmed it also fails without the new changes; logged as a known issue, not yet fixed |
| 6 | Dec 4 | The agent could not open the pull request itself because the GitHub CLI (`gh`) is not installed. | Command not found | Opened GitHub's pre-filled pull request page for Uchenna to submit; did not extract stored GitHub credentials |
| 7 | Dec 4 | The first hosting plan (Gmail email over SMTP on Render's free tier) would not have worked: Render's free tier blocks outgoing SMTP ports, so new players could not have verified their email. | Web research before deploying (Render changelog) | Added sending through Brevo's HTTPS API; the SMTP path is unchanged for local use |
| 8 | Dec 4 | The agent tried to download and run the Litestream backup tool on Uchenna's Mac without asking first. | Blocked by Claude Code's permission check | Stopped and explained instead of working around the block; installed it later, after Uchenna said to proceed, with checksum verification |
| 9 | Dec 4 | A temporary test build changed `tsconfig.json`. | `git status` before committing | Reverted the change before committing |
| 10 | Dec 4 | In the Render setup table, the agent wrote "from the file" as a value. It was entered literally, and the first deploy failed with `invalid input region from the file`. | Render deploy log pasted by Uchenna | Gave a per-field table with the exact value or file line; the redeploy succeeded |
| 11 | Dec 4 | The agent assumed the service URL would be `guessmoji.onrender.com`; Render assigned `guessmoji-4zrj.onrender.com`. Email links would have pointed to the wrong site. | The URL Render reported after the deploy | `APP_URL` corrected on Render; docs updated (`3297c79`) |
| 12 | Dec 4 | The private settings file had `MAIL_FROM` without quotes, which breaks the shell script that reads it. | The agent's check of the file (values not displayed) | Added the quotes |
| 13 | Dec 12 | The reveal acceptance test skipped one puzzle too many. | The test failed on all three screen sizes | Fixed the count in the test; the app was correct |
| 14 | Dec 12 | A review unit test supplied too few fake server replies. | The test failed | Added the missing reply; the app was correct |
| 15 | Dec 13 | While drafting the test log, the agent described Ezana's failed CI run as an "intentional failure exercise" without evidence. | The agent's own review before committing | Reworded to state only what the CI record shows |

### A3. Risks noted by the agent (not yet resolved)

- **Data loss during a deploy.** On Render's free tier, the old and new servers overlap briefly during a deploy. Answers saved in that window can be lost. Deploy only when nobody is playing.
- **Backups could stop silently.** If Backblaze's free daily request caps are reached, backups stop and the next restart restores old data. Check Backblaze's *Caps & Alerts* page.
- **Verification emails land in spam.**
- **Fairness.** The spec and contract changes v0.3 to v0.7 are drafts awaiting Ezana's approval. Shared game rules must match in both builds (contract §4).

### A4. Reflection – Uchenna *(write in your own words)*

- What worked well when using Claude:
- What went wrong, and what I learned from it:
- How I checked the agent's work before accepting it:
- What I would do differently:

---

## Part B – Ezana's build (ChatGPT Pro)

*(Ezana to complete: tasks, mistakes and corrections, and reflection.)*
