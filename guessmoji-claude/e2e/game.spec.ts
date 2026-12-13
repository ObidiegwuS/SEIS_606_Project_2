import { expect, test, type Page } from "@playwright/test";
import countries from "../src/data/puzzles/countries.json" with { type: "json" };
import movies from "../src/data/puzzles/movies.json" with { type: "json" };
import { expectNoHorizontalScroll, formAlert, GOOD_PASSWORD, login, registerAndVerify, uniqueEmail } from "./helpers";

/** Category selection and gameplay against the real app (AT-05 to AT-13). */

async function loggedIn(page: Page, info: Parameters<typeof uniqueEmail>[0]) {
  const email = uniqueEmail(info, "player");
  await registerAndVerify(page, email);
  await login(page, email, GOOD_PASSWORD);
  await expect(page).toHaveURL(/\/home$/);
  return email;
}

const score = (page: Page) => page.getByTestId("total-score");

type Raw = { puzzles: { id: string; difficulty: string; emojis: string; answer: string }[] };
const level = (data: Raw, difficulty: string) => data.puzzles.filter((p) => p.difficulty === difficulty);

async function answer(page: Page, text: string) {
  await page.getByLabel("Your answer", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Submit Answer" }).click();
}

test("category screen appears right after login with both categories", async ({ page }, info) => {
  await loggedIn(page, info);
  await expect(page.getByRole("heading", { name: "Choose a category" })).toBeVisible();

  const movies = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Movies" }) });
  await expect(movies.getByRole("img", { name: /clapperboard/i })).toBeVisible();
  await expect(movies.getByText("Guess the movie title using emojis.")).toBeVisible();
  await expect(movies.getByRole("link", { name: "Play Movies" })).toBeVisible();

  const countries = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Countries" }) });
  await expect(countries.getByRole("img", { name: /globe/i })).toBeVisible();
  await expect(countries.getByText("Guess the country using emojis.")).toBeVisible();
  await expect(countries.getByRole("link", { name: "Play Countries" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Log Out" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("categories.png"), fullPage: true });
});

test("AT-05/AT-06: each category opens its own game and puzzle collection, with a way back", async ({ page }, info) => {
  await loggedIn(page, info);

  await page.getByRole("link", { name: "Play Movies" }).click();
  await expect(page).toHaveURL(/\/play\/movies$/);
  await page.getByRole("link", { name: "Play Easy" }).click();
  await expect(page).toHaveURL(/\/play\/movies\/easy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Movies" })).toBeVisible();
  await expect(page.getByTestId("level-tag")).toHaveText("🟢 Easy level");
  await expect(page.getByTestId("emoji-clue")).toHaveText("🦁👑");
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("movies.png"), fullPage: true });

  await page.getByRole("link", { name: "Difficulty" }).click();
  await expect(page).toHaveURL(/\/play\/movies$/);
  await page.getByRole("link", { name: "Categories" }).click();
  await expect(page).toHaveURL(/\/home$/);

  await page.getByRole("link", { name: "Play Countries" }).click();
  await page.getByRole("link", { name: "Play Easy" }).click();
  await expect(page).toHaveURL(/\/play\/countries\/easy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Countries" })).toBeVisible();
  await expect(page.getByTestId("emoji-clue")).toHaveText("🍁🏒🫎");
  await expect(page.getByRole("button", { name: "Log Out" })).toBeVisible();
});

test("AT-07 to AT-11: answering, hints, scoring, and no duplicate points", async ({ page }, info) => {
  await loggedIn(page, info);
  await page.goto("/play/movies/easy");
  await expect(score(page)).toHaveText("0");

  // Hint
  await page.getByRole("button", { name: /show hint/i }).click();
  await expect(page.getByText(/young lion prince/)).toBeVisible();

  // AT-10 blank
  await answer(page, "   ");
  await expect(page.getByText("Enter an answer before submitting.")).toBeVisible();

  // AT-08 incorrect
  await answer(page, "Bambi");
  await expect(formAlert(page)).toHaveText("Not quite — try again. No points awarded.");
  await expect(score(page)).toHaveText("0");

  // AT-07 + AT-09 correct, odd capitalization and spacing
  await answer(page, "  tHe   LION king ");
  await expect(page.getByRole("status")).toHaveText("Correct! +10 points. The answer is The Lion King.");
  await expect(score(page)).toHaveText("10");
  await expect(page.getByText("1 of 10 solved · +10 pts this round")).toBeVisible();

  // AT-11: replaying the answer straight to the API earns nothing extra
  const replay = await page.request.post("/api/game/answer", { data: { puzzleId: "movie-001", answer: "The Lion King" } });
  expect(await replay.json()).toMatchObject({ result: "already_solved", pointsAwarded: 0, score: 10 });
  await page.reload();
  await expect(score(page)).toHaveText("10");

  // Next puzzle
  await expect(page.getByTestId("emoji-clue")).toHaveText("🚢🧊💔");
  await page.getByRole("button", { name: "← Previous" }).click();
  await expect(page.getByText("✓ Solved")).toBeVisible();
  await expect(page.getByLabel("Your answer", { exact: true })).toHaveCount(0);
});

test("AT-12: progress and score persist after logging out and back in", async ({ page }, info) => {
  const email = await loggedIn(page, info);
  await page.goto("/play/countries/easy");
  await answer(page, "canada");
  await expect(score(page)).toHaveText("10");

  await page.getByRole("button", { name: "Log Out" }).click();
  await expect(page).toHaveURL(/\/login\?loggedOut=1$/);
  await login(page, email, GOOD_PASSWORD);
  await expect(page).toHaveURL(/\/home$/);

  await expect(score(page)).toHaveText("10");
  const countries = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Countries" }) });
  await expect(countries.getByText("1 of 30 solved")).toBeVisible();
  await page.getByRole("link", { name: "Play Countries" }).click();
  const easy = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Easy" }) });
  await expect(easy.getByText("1 of 10 solved")).toBeVisible();
  await easy.getByRole("link", { name: "Play Easy" }).click();
  await expect(page.getByTestId("emoji-clue")).toHaveText("🗼🥐🍷"); // resumes at first unsolved
});

test("AT-13 and auth: game screens and answers need a valid session; progress is private", async ({ page, browser }, info) => {
  // Not logged in
  for (const path of ["/home", "/play/movies", "/play/countries", "/play/movies/easy", "/play/countries/hard"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
  expect((await page.request.post("/api/game/answer", { data: { puzzleId: "movie-001", answer: "Lion King" } })).status()).toBe(401);

  // Player A scores; player B sees none of it
  await loggedIn(page, info);
  await page.goto("/play/movies/easy");
  await answer(page, "lion king");
  await expect(score(page)).toHaveText("10");

  const other = await browser.newContext();
  const pageB = await other.newPage();
  await loggedIn(pageB, info);
  await expect(score(pageB)).toHaveText("0");
  await pageB.goto("/play/movies/easy");
  await expect(pageB.getByTestId("emoji-clue")).toHaveText("🦁👑");
  await expect(pageB.getByText("0 of 10 solved · +0 pts this round")).toBeVisible();
  await other.close();

  // Unknown category
  const res = await page.goto("/play/sports");
  expect(res?.status()).toBe(404);
  expect((await page.goto("/play/movies/expert"))?.status()).toBe(404);
});

test("GuessMoji logo returns to the Home Screen and keeps the user logged in", async ({ page }, info) => {
  const email = await loggedIn(page, info);
  const before = (await page.context().cookies()).find((c) => c.name === "guessmoji_session")?.value;
  expect(before).toBeTruthy();

  for (const start of ["/home", "/play/movies", "/play/countries/medium"]) {
    await page.goto(start);
    const logo = page.getByRole("link", { name: "Return Home" });
    await expect(logo).toHaveAttribute("title", "Return Home");
    await logo.click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole("heading", { name: "Choose a category" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Log Out" })).toBeVisible();
  }

  // Session is untouched: same cookie, and the API still knows who we are.
  const after = (await page.context().cookies()).find((c) => c.name === "guessmoji_session")?.value;
  expect(after).toBe(before);
  const me = await page.request.get("/api/me");
  expect(me.status()).toBe(200);
  expect((await me.json()).email).toBe(email);
});

test("each category offers Easy, Medium, and Hard, and each loads its own 10 puzzles", async ({ page }, info) => {
  await loggedIn(page, info);
  for (const [slug, name, data] of [["movies", "Movies", movies], ["countries", "Countries", countries]] as const) {
    await page.getByRole("link", { name: `Play ${name}` }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    const levels = page.getByRole("list", { name: `${name} difficulty levels` }).getByRole("article");
    await expect(levels).toHaveCount(3);
    await expect(levels.getByRole("heading", { level: 2 })).toHaveText(["🟢 Easy", "🟡 Medium", "🔴 Hard"]);
    await expect(levels.getByText("0 of 10 solved")).toHaveCount(3);
    await expectNoHorizontalScroll(page);
    await page.screenshot({ path: info.outputPath(`${slug}-levels.png`), fullPage: true });

    for (const [difficulty, label] of [["medium", "🟡 Medium level"], ["hard", "🔴 Hard level"]] as const) {
      await page.getByRole("link", { name: `Play ${label.split(" ")[1]}` }).click();
      await expect(page).toHaveURL(new RegExp(`/play/${slug}/${difficulty}$`));
      await expect(page.getByTestId("level-tag")).toHaveText(label);
      await expect(page.getByText("Puzzle 1 of 10")).toBeVisible();
      await expect(page.getByTestId("emoji-clue")).toHaveText(level(data, difficulty)[0].emojis);
      await page.getByRole("link", { name: "Difficulty" }).click();
    }
    await page.getByRole("link", { name: "Categories" }).click();
  }
});

test("playing a full level shows the final score, and replay starts a fresh round with no repeat points", async ({ page }, info) => {
  await loggedIn(page, info);
  const puzzles = level(countries, "medium");
  await page.goto("/play/countries/medium");

  // Solve 9, skip the last one.
  for (const p of puzzles.slice(0, 9)) {
    await expect(page.getByTestId("emoji-clue")).toHaveText(p.emojis);
    await answer(page, p.answer.toLowerCase());
    await expect(page.getByRole("status")).toContainText("Correct! +10 points.");
    await page.getByRole("button", { name: "Next puzzle →" }).click();
  }
  await expect(score(page)).toHaveText("90");
  await expect(page.getByText("Puzzle 10 of 10")).toBeVisible();
  await page.getByRole("button", { name: "See results →" }).click();

  await expect(page.getByRole("heading", { name: "Level finished" })).toBeVisible();
  await expect(page.getByText("Countries · Medium")).toBeVisible();
  await expect(page.getByTestId("final-score")).toHaveText("9 / 10correct");
  await expect(page.getByText("+90 points earned this round")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("results.png"), fullPage: true });

  // Replay: clues hidden again; a correct answer earns no new points.
  await page.getByRole("button", { name: "Replay level" }).click();
  await expect(page.getByText("Puzzle 1 of 10")).toBeVisible();
  await expect(page.getByText("0 of 10 solved · +0 pts this round")).toBeVisible();
  await answer(page, puzzles[0].answer);
  await expect(page.getByRole("status")).toContainText("you already solved this one, so no extra points");
  await expect(score(page)).toHaveText("90");

  // Finishing the last puzzle for the first time still earns its points.
  await page.getByRole("button", { name: "Next puzzle →" }).click();
  for (let i = 1; i < 9; i++) await page.getByRole("button", { name: "Skip →" }).click();
  await answer(page, puzzles[9].answer);
  await expect(page.getByRole("status")).toContainText("Correct! +10 points.");
  await page.getByRole("button", { name: "See results →" }).click();
  await expect(page.getByTestId("final-score")).toHaveText("2 / 10correct");
  await expect(page.getByText("+10 points earned this round")).toBeVisible();
  await expect(score(page)).toHaveText("100");

  // Back on the difficulty screen, saved progress shows the level fully solved.
  await page.getByRole("link", { name: "Choose difficulty" }).click();
  await expect(page).toHaveURL(/\/play\/countries$/);
  const medium = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Medium" }) });
  await expect(medium.getByText("10 of 10 solved")).toBeVisible();
  await medium.getByRole("link", { name: "Play Medium" }).click();
  await expect(page.getByRole("heading", { name: "🎉 Level complete!" })).toBeVisible();
  await page.getByRole("link", { name: "Back to categories" }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test("each category has its own refresh: cancel keeps progress, refresh resets only that category", async ({ page }, info) => {
  await loggedIn(page, info);
  const card = (name: string) => page.getByRole("article").filter({ has: page.getByRole("heading", { name, level: 2 }) });
  const confirmText =
    "Are you sure you want to refresh this category? All questions, points, and progress for this category will be reset.";

  // Earn points in both categories, at two difficulties in Movies.
  await page.goto("/play/movies/easy");
  await answer(page, "lion king");
  await expect(score(page)).toHaveText("10");
  await page.goto("/play/movies/hard");
  const hardMovies = level(movies, "hard");
  await answer(page, hardMovies[0].answer);
  await expect(score(page)).toHaveText("20");
  await page.goto("/play/countries/easy");
  await answer(page, "canada");
  await expect(score(page)).toHaveText("30");
  await page.getByRole("button", { name: "Next puzzle →" }).click();
  await answer(page, "france");
  await expect(score(page)).toHaveText("40");

  await page.goto("/home");
  await expect(card("Movies").getByText("2 of 30 solved")).toBeVisible();
  await expect(card("Countries").getByText("2 of 30 solved")).toBeVisible();
  await expect(card("Movies").getByRole("button", { name: "Refresh Movies" })).toBeVisible();
  await expect(card("Countries").getByRole("button", { name: "Refresh Countries" })).toBeVisible();

  // Cancel keeps everything (also via Escape).
  await card("Movies").getByRole("button", { name: "Refresh Movies" }).click();
  const dialog = page.getByRole("dialog", { name: "Refresh Movies?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(confirmText);
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("refresh-confirm.png"), fullPage: false });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await card("Movies").getByRole("button", { name: "Refresh Movies" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(score(page)).toHaveText("40");
  await expect(card("Movies").getByText("2 of 30 solved")).toBeVisible();

  // Refresh Movies: Movies resets at every level; Countries is unchanged.
  let refreshCalls = 0;
  page.on("request", (r) => r.url().endsWith("/api/game/refresh") && refreshCalls++);
  await card("Movies").getByRole("button", { name: "Refresh Movies" }).click();
  await dialog.getByRole("button", { name: "Refresh", exact: true }).dblclick();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Movies has been refreshed." })).toBeVisible();
  expect(refreshCalls).toBe(1);
  await expect(score(page)).toHaveText("20");
  await expect(card("Movies").getByText("0 of 30 solved")).toBeVisible();
  await expect(card("Countries").getByText("2 of 30 solved")).toBeVisible();

  await card("Movies").getByRole("link", { name: "Play Movies" }).click();
  const levels = page.getByRole("list", { name: "Movies difficulty levels" }).getByRole("article");
  await expect(levels.getByText("0 of 10 solved")).toHaveCount(3);
  for (const d of ["easy", "medium", "hard"]) {
    await page.goto(`/play/movies/${d}`);
    await expect(page.getByText("Puzzle 1 of 10")).toBeVisible();
    await expect(page.getByText("0 of 10 solved · +0 pts this round")).toBeVisible();
  }
  // Points can be earned again on the refreshed category.
  await page.goto("/play/movies/hard");
  const clue = await page.getByTestId("emoji-clue").textContent();
  await answer(page, hardMovies.find((p) => p.emojis === clue)!.answer);
  await expect(page.getByRole("status")).toContainText("Correct! +10 points.");
  await expect(score(page)).toHaveText("30");

  // Countries still has its progress and original order.
  await page.goto("/play/countries/easy");
  await expect(page.getByText("2 of 10 solved")).toBeVisible();
  await expect(page.getByTestId("emoji-clue")).toHaveText("🍕🍝🛵"); // resumes at first unsolved

  // Refresh Countries: Movies (now 1 solved) is unchanged.
  await page.goto("/home");
  await card("Countries").getByRole("button", { name: "Refresh Countries" }).click();
  await page.getByRole("dialog", { name: "Refresh Countries?" }).getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(card("Countries").getByText("0 of 30 solved")).toBeVisible();
  await expect(card("Movies").getByText("1 of 30 solved")).toBeVisible();
  await expect(score(page)).toHaveText("10");
});

test("after a wrong answer the player can reveal the answer, which earns no points until the category is refreshed", async ({ page }, info) => {
  await loggedIn(page, info);
  const easyMovies = level(movies, "easy");
  await page.goto("/play/movies/easy");
  await expect(page.getByTestId("emoji-clue")).toHaveText(easyMovies[0].emojis);

  // No reveal before trying; a wrong answer offers it.
  await expect(page.getByRole("button", { name: /reveal answer/i })).toHaveCount(0);
  await answer(page, "definitely wrong");
  await expect(formAlert(page)).toContainText("Not quite");
  await page.getByRole("button", { name: "👁 Reveal answer" }).click();
  await expect(page.getByText(/won.t be able to earn points for this puzzle unless you refresh the Movies category/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("reveal-confirm.png"), fullPage: false });

  // "Keep trying" closes the warning without revealing.
  await page.getByRole("button", { name: "Keep trying" }).click();
  await expect(page.getByTestId("revealed-answer")).toHaveCount(0);

  // Confirm: answer shown, no points, saved across a reload.
  await page.getByRole("button", { name: "👁 Reveal answer" }).click();
  await page.getByRole("button", { name: "Reveal answer", exact: true }).click();
  const revealed = page.getByTestId("revealed-answer");
  await expect(revealed).toContainText(`The answer is ${easyMovies[0].answer}.`);
  await expect(revealed).toContainText("No points for this puzzle.");
  await expect(score(page)).toHaveText("0");
  await page.reload();
  await expect(page.getByTestId("emoji-clue")).toHaveText(easyMovies[1].emojis); // opens on the next unplayed puzzle
  await page.getByRole("button", { name: "← Previous" }).click();
  await expect(page.getByTestId("revealed-answer")).toContainText(easyMovies[0].answer);

  // A correct answer on a replay still earns nothing.
  await page.goto("/play/movies/easy");
  await expect(page.getByText("Puzzle 2 of 10")).toBeVisible(); // puzzle 1 is revealed, so play resumes at 2
  for (let i = 2; i < 10; i++) await page.getByRole("button", { name: "Skip →" }).click();
  await page.getByRole("button", { name: "See results →" }).click();
  await expect(page.getByTestId("revealed-count")).toContainText("1 answer was revealed and earned no points.");
  await page.getByRole("button", { name: "Replay level" }).click();
  await answer(page, easyMovies[0].answer);
  await expect(page.getByRole("status")).toContainText("you revealed this answer earlier, so no points");
  await expect(score(page)).toHaveText("0");

  // Refreshing Movies makes it worth points again.
  await page.goto("/home");
  await page.getByRole("button", { name: "Refresh Movies" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Movies has been refreshed." })).toBeVisible();
  await page.goto("/play/movies/easy");
  await expect(page.getByTestId("revealed-answer")).toHaveCount(0);
  const clue = await page.getByTestId("emoji-clue").textContent();
  await answer(page, easyMovies.find((p) => p.emojis === clue)!.answer);
  await expect(page.getByRole("status")).toContainText("Correct! +10 points.");
  await expect(score(page)).toHaveText("10");
});

test("after finishing a level the player can review their answers and go back to an unsolved puzzle", async ({ page }, info) => {
  await loggedIn(page, info);
  const easyCountries = level(countries, "easy");
  await page.goto("/play/countries/easy");

  await answer(page, easyCountries[0].answer.toUpperCase());
  await expect(page.getByRole("status")).toContainText("Correct!");
  await page.getByRole("button", { name: "Next puzzle →" }).click();
  await answer(page, "Atlantis");
  await expect(formAlert(page)).toContainText("Not quite");
  for (let i = 2; i < 10; i++) await page.getByRole("button", { name: "Skip →" }).click();
  await page.getByRole("button", { name: "See results →" }).click();
  await expect(page.getByTestId("final-score")).toContainText("1 / 10");

  await page.getByRole("button", { name: "Review answers" }).click();
  await expect(page.getByRole("heading", { name: "Review your answers" })).toBeFocused();
  const items = page.getByTestId("review-item");
  await expect(items).toHaveCount(10);
  await expect(items.nth(0)).toContainText("✓ Solved");
  await expect(items.nth(0)).toContainText(`Correct answer: ${easyCountries[0].answer}`);
  await expect(items.nth(1)).toContainText("Your answer: Atlantis ✗ incorrect");
  await expect(items.nth(1)).not.toContainText(easyCountries[1].answer); // unsolved answers stay hidden
  await expect(items.nth(2)).toContainText("Skipped");
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("review.png"), fullPage: true });

  // Jump back to the missed puzzle and solve it.
  await items.nth(1).getByRole("button", { name: "Try puzzle 2" }).click();
  await expect(page.getByText("Puzzle 2 of 10")).toBeVisible();
  await expect(page.getByLabel("Your answer", { exact: true })).toBeFocused();
  await answer(page, easyCountries[1].answer);
  await expect(page.getByRole("status")).toContainText("Correct!");
  await expect(score(page)).toHaveText("20");
});
