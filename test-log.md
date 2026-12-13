# GuessMoji – Test Log (Claude build)

**Project:** GuessMoji, SEIS 606 Project 2
**Build:** `guessmoji-claude/` (Uchenna Obidiegwu, built with Claude Code)
**Last updated:** December 13, 2026

This log records automated test results, continuous integration (CI) evidence, and manual checks for the Claude build. Every number below comes from an actual test run or a GitHub Actions run. Test names are quoted as they appear in the code.

## 1. How the build is tested

| Layer | Tool | Command (in `guessmoji-claude/`) | What it covers |
|---|---|---|---|
| Typecheck | TypeScript | `npm run typecheck` | Type errors across the app and tests |
| Unit and server tests | Vitest (jsdom and Node) | `npm test` | Answer matching, validation, forms, registration, verification, login, lockout, password reset, sessions, scoring, difficulty levels, refresh, reveal, review, mailer |
| Acceptance tests | Playwright | `npm run test:e2e` | The real app in a browser on **desktop, mobile and tablet** sizes, built into its own folder (`.next-e2e`) |
| CI | GitHub Actions (`.github/workflows/ci.yml`) | Runs automatically | Two jobs on every pull request and every push to `main`: **Typecheck and unit tests**, and **Acceptance tests (Playwright)** |

## 2. CI evidence (GitHub Actions)

All runs of the CI workflow in this repository, newest first. Links open the run on GitHub.

| Date | Branch / event | Commit | Result | Run |
|---|---|---|---|---|
| Dec 13, 2026 | `main`, push (merge of PR #6 "Reveal answer, Review answers, and project logs") | `eca3b07` | ✅ Passed (both jobs) | [49148544348](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/49148544348) |
| Dec 13, 2026 | `uchenna-guessmoji-bulid`, [pull request #6](https://github.com/ObidiegwuS/SEIS_606_Project_2/pull/6) (first CI run on the reveal and review features) | `f976441` | ✅ Passed (both jobs) | [49148286177](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/49148286177) |
| Dec 4, 2026 | `main`, push (merge of PR #5 "Peer Review Stage") | `b89673e` | ✅ Passed (both jobs) | [47380056606](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/47380056606) |
| Dec 4, 2026 | `uchenna-guessmoji-bulid`, pull request #5 | `13f23e3` | ✅ Passed | [47373548624](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/47373548624) |
| Dec 3, 2026 | `main`, push (merge of PR #4) | `f6309d3` | ✅ Passed | [47014913603](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/47014913603) |
| Dec 3, 2026 | `uchenna-guessmoji-bulid`, pull request #4 | `b8e4a4a` | ✅ Passed after the fix | [47006712288](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/47006712288) |
| Dec 3, 2026 | `uchenna-guessmoji-bulid`, pull request #4 | `b931cc2` | ❌ Failed: typecheck and acceptance tests | [47005747591](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/47005747591) |
| Dec 2, 2026 | `ezana-week12-failure`, pull request #3 "Demonstrate CI catching incorrect scoring" (Ezana) | `68d61ed` | ✅ Passed | [46960925919](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/46960925919) |
| Dec 2, 2026 | `ezana-week12-failure`, pull request #3 "Demonstrate CI catching incorrect scoring" (Ezana) | `cea437a` | ❌ Failed; passed on the next commit (`68d61ed`) | [46960550657](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/46960550657) |
| Dec 2, 2026 | `ezana-week12-ci`, pull request #2 (Ezana) | `ab15cdf` | ✅ Passed | [46946378947](https://github.com/ObidiegwuS/SEIS_606_Project_2/actions/runs/46946378947) |

**A failure CI caught (Dec 3):** in run 47005747591, the first CI run on the Claude build failed at "Run npm run typecheck" and "Run acceptance tests". The puzzle files in `src/data/puzzles/` had never been committed, because a `.gitignore` rule was hiding them. The app worked locally but not on a clean checkout. Commit `b8e4a4a` ("Fix CI: commit the puzzle files that .gitignore was hiding") fixed it, and run 47006712288 passed.

**All CI runs on `main`:** <https://github.com/ObidiegwuS/SEIS_606_Project_2/actions?query=branch%3Amain>

## 3. Local test runs by feature

Each feature was tested locally before it was committed. The counts are for the whole suite at that point.

| Date | Change (commit) | Typecheck | Unit tests | Acceptance tests (3 screen sizes) |
|---|---|---|---|---|
| Dec 3–4, 2026 | Home Screen Update, difficulty levels, refresh button, separate test build folder (`51a5915` to `13f23e3`) | ✅ | ✅ 119 passed | ✅ 93 passed |
| Dec 4, 2026 | Cloud hosting on Render (`b9ba6f1`, branch `render-hosting`) | ✅ | ✅ 124 passed (5 new mailer tests) | ✅ 93 passed |
| Dec 12, 2026 | Added Reveal button (`27cc3bb`) | ✅ | ✅ 139 passed (20 new) | ✅ 96 passed |
| Dec 12, 2026 | Added Review Answer Button (`6616ad8`) | ✅ | ✅ 143 passed (4 new) | ✅ 99 passed |
| Dec 12, 2026 | Reveal and review merged into `render-hosting` for deployment (`0f9bb7e`) | ✅ | ✅ 148 passed | ✅ 99 passed |
| **Dec 13, 2026, 12:35 CST** | **Fresh run for this log on `uchenna-guessmoji-bulid` (`6616ad8`), Node 24.22.0** | ✅ | ✅ **143 passed** (11 files) | ✅ **99 passed** (33 tests × desktop, mobile, tablet) |

Branch `uchenna-guessmoji-bulid` has 5 fewer unit tests than `render-hosting` because the mailer tests come with the hosting work.

### Known flaky test

- **"04 password shorter than 7 characters"** sometimes fails with `no such table: users` when it is the first test to run against a brand-new test database. It also fails without any of the December changes, so it predates them. It passes when the suite is rerun.
- On Dec 12, one acceptance test failed once during the reveal-button run and passed on the immediate full rerun. This is most likely the same flaky test.
- Not fixed yet.

## 4. Acceptance test coverage (spec.md §5)

| Test | Automated unit or server test | Automated acceptance test (Playwright) |
|---|---|---|
| AT-01 Register with valid information | `registerUser` › "creates an unverified account and emails a verification link" | "01 successful registration" |
| AT-02 Register with an existing email | "rejects a duplicate email, regardless of case (AT-02)" | "03 duplicate email address" |
| AT-03 Log in, verified account | "logs in a verified account … (AT-03)" | "13 successful login" |
| AT-04 Log in, wrong credentials | "rejects unknown emails and wrong passwords the same way (AT-04)" | "14 incorrect password" |
| AT-05 / AT-06 Movies or Countries, then a difficulty | difficulty level tests in `game.server.test.ts` | "AT-05/AT-06: each category opens its own game…", "each category offers Easy, Medium, and Hard…" |
| AT-07 to AT-11 Correct, incorrect, capitalization, blank, no duplicate points | `submitAnswer` tests, `answers.test.ts` | "AT-07 to AT-11: answering, hints, scoring, and no duplicate points" |
| AT-12 Progress kept after log out and back in | progress tests | "AT-12: progress and score persist after logging out and back in" |
| AT-13 Another user's progress | per-player tests, `/api/me` tests | "AT-13 and auth: game screens and answers need a valid session; progress is private" |
| AT-14 Password rules | `validation.test.ts`, `forms.test.tsx` | "04" to "07" password tests |
| AT-15 Confirmation mismatch | `forms.test.tsx` | "08 password confirmation mismatch" |
| AT-16 Unverified login | "blocks an unverified account even with the correct password" | "15 unverified account login attempt" |
| AT-17 Verification link | `email verification` tests | "09 successful email verification" |
| AT-18 New verification email | `resendVerification` › "sends a new link, invalidates the old one…" | Unit and server tests only |
| AT-19 Lockout after 3 wrong passwords | `login lockout` › "allows 3 tries, then locks the account for 24 hours…" | Unit and server tests only |
| AT-20 Forgot password | `forgot / reset password` tests | Unit and server tests only |

Supporting checks (not scored separately) also have automated tests: the invalid, expired and reused verification links; logout; protected pages; layout on 3 screen sizes; the logo; the levels; replay; refresh; reveal; and review.

## 5. Live site checks (Render deployment)

The live site is <https://guessmoji-4zrj.onrender.com>.

| Date | Check | How | Result |
|---|---|---|---|
| Dec 4, 2026 | Pages load; logged-out visitors are sent to login; game APIs refuse requests without a login (401) | Automated requests from outside the host | ✅ |
| Dec 4, 2026 | Existing accounts and scores carried over from the old Mac-hosted database | Manual (Uchenna) | ✅ |
| Dec 4, 2026 | Sign-up verification email arrives | Manual (Uchenna) | ✅ Arrives, but in the **spam** folder |
| Dec 4, 2026 | Points survive a server restart (database backup and restore) | Manual (Uchenna), with a manual redeploy | ✅ |
| Dec 4, 2026 | Site works with the host Mac shut down | Manual (Uchenna) | ✅ |
| Dec 12, 2026 | Reveal and review deployed: new version serving, pages load, protected routes and APIs require a login | Automated requests after the deploy | ✅ |
| Dec 12, 2026 | Reveal and review on a real phone; scores kept after the deploy | Manual | Not yet recorded |

## 6. Open items

- AT-18 to AT-20 have no browser-level (Playwright) tests yet. Unit and server tests cover them.
- Fix the flaky "04 password shorter than 7 characters" test.
