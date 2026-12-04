// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/mailer", () => ({ sendVerificationEmail: vi.fn(), sendPasswordResetEmail: vi.fn() }));

const { closeDb, getDb } = await import("@/server/db");
const { hashPassword } = await import("@/server/password");
const { createSession } = await import("@/server/sessions");
const { getClientPuzzles, getPlayerLevel, getProgress, resetCategory, submitAnswer } = await import("@/server/progress");
const { findPuzzle, getCollection, getLevel, loadCollection } = await import("@/server/puzzles");
const { normalizeAnswer } = await import("@/lib/game/answers");
const { DIFFICULTY_SLUGS } = await import("@/lib/game/difficulties");
const { CATEGORY_SLUGS } = await import("@/lib/game/categories");
const { POST } = await import("@/app/api/game/answer/route");
const { POST: REFRESH } = await import("@/app/api/game/refresh/route");

async function makeUser(email: string) {
  const id = crypto.randomUUID();
  getDb()
    .prepare("INSERT INTO users (id, email, password_hash, email_verified) VALUES (?, ?, ?, 1)")
    .run(id, email, await hashPassword("Emoji#2026"));
  return { id, token: createSession(id).token };
}

function post(body: unknown, token?: string) {
  return POST(
    new NextRequest("http://localhost:3000/api/game/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { cookie: `guessmoji_session=${token}` } : {}) },
      body: JSON.stringify(body),
    }),
  );
}

const lionKing = () => getCollection("movies").find((p) => p.id === "movie-001")!;

beforeEach(() => {
  process.env.DATABASE_PATH = ":memory:";
});
afterEach(() => closeDb());

describe("separate collections (AT-05, AT-06)", () => {
  it("movies and countries load different puzzles", () => {
    const movies = getCollection("movies").map((p) => p.id);
    const countries = getCollection("countries").map((p) => p.id);
    expect(movies.every((id) => id.startsWith("movie-"))).toBe(true);
    expect(countries.every((id) => id.startsWith("country-"))).toBe(true);
  });

  it("never sends unsolved answers to the browser", async () => {
    const { id } = await makeUser("a@example.com");
    const puzzles = getClientPuzzles(id, "movies", "easy");
    expect(puzzles.every((p) => !("answer" in p))).toBe(true);
    expect(JSON.stringify(puzzles)).not.toContain("Lion King");
    expect(JSON.stringify(puzzles)).not.toContain('"accepted"');
  });
});

describe("difficulty levels", () => {
  it("every category has exactly 10 puzzles at Easy, Medium, and Hard", () => {
    for (const category of CATEGORY_SLUGS) {
      expect(getCollection(category)).toHaveLength(30);
      for (const level of DIFFICULTY_SLUGS) {
        const puzzles = getLevel(category, level);
        expect(puzzles, `${category}/${level}`).toHaveLength(10);
        expect(puzzles.every((p) => p.category === category && p.difficulty === level)).toBe(true);
      }
    }
  });

  it("never repeats a question across levels or categories", () => {
    const all = CATEGORY_SLUGS.flatMap((c) => getCollection(c));
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    expect(new Set(all.map((p) => normalizeAnswer(p.answer))).size).toBe(all.length);
    expect(new Set(all.map((p) => p.emojis)).size).toBe(all.length);
    expect(all.every((p) => p.hint.trim().length > 0)).toBe(true);
  });

  it("keeps the original 10 puzzles per category as the Easy level, so saved progress carries over", () => {
    expect(getLevel("movies", "easy").map((p) => p.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `movie-${String(i + 1).padStart(3, "0")}`),
    );
    expect(getLevel("countries", "easy")[0]).toMatchObject({ id: "country-001", answer: "Canada" });
    expect(findPuzzle("movie-001")?.difficulty).toBe("easy");
  });

  it("loads only the selected level's puzzles", async () => {
    const { id } = await makeUser("a@example.com");
    const hard = getClientPuzzles(id, "countries", "hard");
    expect(hard.map((p) => p.id)).toEqual(getLevel("countries", "hard").map((p) => p.id));
    expect(hard.some((p) => p.id === "country-001")).toBe(false);
  });

  it("scores Medium and Hard puzzles like any other and tracks them per level", async () => {
    const { id } = await makeUser("a@example.com");
    const hard = getLevel("movies", "hard")[0];
    expect(submitAnswer(id, { puzzleId: hard.id, answer: hard.answer.toUpperCase() })).toMatchObject({
      status: "correct",
      pointsAwarded: 10,
    });
    expect(submitAnswer(id, { puzzleId: hard.id, answer: hard.answer })).toMatchObject({ pointsAwarded: 0 });
    expect(getProgress(id).categories.movies.levels).toMatchObject({
      easy: { solved: 0 },
      medium: { solved: 0 },
      hard: { solved: 1, points: 10 },
    });
  });

  it("rejects a puzzle file with the wrong number of puzzles, an unknown difficulty, or a repeated answer", () => {
    const easy = getLevel("movies", "easy").map(({ category: _c, ...p }) => p);
    const rest = getCollection("movies").filter((p) => p.difficulty !== "easy").map(({ category: _c, ...p }) => p);
    expect(() => loadCollection({ category: "movies", puzzles: [...easy.slice(1), ...rest] }, "movies")).toThrow(
      "movies/easy has 9 puzzles",
    );
    expect(() =>
      loadCollection({ category: "movies", puzzles: [{ ...easy[0], difficulty: "expert" }, ...easy.slice(1), ...rest] }, "movies"),
    ).toThrow('unknown difficulty "expert"');
    expect(() =>
      loadCollection({ category: "movies", puzzles: [...easy, ...rest.slice(1), { ...rest[0], answer: "titanic" }] }, "movies"),
    ).toThrow("share the answer");
  });
});

describe("submitAnswer", () => {
  it("awards points for a correct answer (AT-07) and reveals it after solving", async () => {
    const { id } = await makeUser("a@example.com");
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "the lion king" })).toMatchObject({
      status: "correct",
      pointsAwarded: 10,
      alreadySolved: false,
      score: 10,
    });
    expect(getClientPuzzles(id, "movies", "easy")[0]).toMatchObject({ solved: true, answer: lionKing().answer });
  });

  it("gives no points for an incorrect answer (AT-08)", async () => {
    const { id } = await makeUser("a@example.com");
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "Bambi" })).toEqual({ status: "incorrect", score: 0 });
    expect(getProgress(id).score).toBe(0);
  });

  it("rejects blank answers (AT-10)", async () => {
    const { id } = await makeUser("a@example.com");
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "   " })).toEqual({ status: "blank" });
    expect(submitAnswer(id, { puzzleId: "movie-001" })).toEqual({ status: "blank" });
  });

  it("never awards duplicate points (AT-11)", async () => {
    const { id } = await makeUser("a@example.com");
    submitAnswer(id, { puzzleId: "country-002", answer: "France" });
    expect(submitAnswer(id, { puzzleId: "country-002", answer: "FRANCE" })).toMatchObject({
      status: "correct",
      pointsAwarded: 0,
      alreadySolved: true,
      score: 10,
    });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM puzzle_completions").get()).toEqual({ n: 1 });
  });

  it("tracks progress per category and keeps players separate (AT-13)", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");
    submitAnswer(a.id, { puzzleId: "movie-001", answer: "Lion King" });
    submitAnswer(a.id, { puzzleId: "country-001", answer: "Canada" });
    expect(getProgress(a.id)).toMatchObject({
      score: 20,
      categories: {
        movies: { solved: 1, total: 30, levels: { easy: { solved: 1, total: 10, points: 10 }, medium: { solved: 0, total: 10 } } },
        countries: { solved: 1, total: 30, levels: { easy: { solved: 1, total: 10 }, hard: { solved: 0, total: 10 } } },
      },
    });
    expect(getProgress(b.id).score).toBe(0);
    expect(getClientPuzzles(b.id, "movies", "easy")[0].solved).toBe(false);
  });

  it("rejects unknown puzzles and over-long answers", async () => {
    const { id } = await makeUser("a@example.com");
    expect(submitAnswer(id, { puzzleId: "movie-999", answer: "x" })).toEqual({ status: "unknown_puzzle" });
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "a".repeat(101) })).toEqual({ status: "too_long" });
  });
});

describe("POST /api/game/answer", () => {
  it("requires a logged-in, verified user", async () => {
    expect((await post({ puzzleId: "movie-001", answer: "Lion King" })).status).toBe(401);
    expect((await post({ puzzleId: "movie-001", answer: "Lion King" }, "forged")).status).toBe(401);
  });

  it("records points for the session's user only, ignoring any userId in the body", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");
    const res = await post({ puzzleId: "movie-001", answer: "Lion King", userId: b.id }, a.token);
    expect(await res.json()).toMatchObject({ result: "correct", pointsAwarded: 10, score: 10 });
    expect(getProgress(a.id).score).toBe(10);
    expect(getProgress(b.id).score).toBe(0);
  });

  it("returns already_solved with 0 points on repeat, 400 on blank, and no-store", async () => {
    const a = await makeUser("a@example.com");
    await post({ puzzleId: "movie-002", answer: "titanic" }, a.token);
    const again = await post({ puzzleId: "movie-002", answer: "Titanic" }, a.token);
    expect(await again.json()).toMatchObject({ result: "already_solved", pointsAwarded: 0, score: 10 });
    expect(again.headers.get("cache-control")).toBe("no-store");
    expect((await post({ puzzleId: "movie-002", answer: " " }, a.token)).status).toBe(400);
  });
});

/** Solves the first n puzzles of a level for a player. */
function solve(userId: string, category: "movies" | "countries", difficulty: "easy" | "medium" | "hard", n: number) {
  for (const p of getPlayerLevel(userId, category, difficulty).slice(0, n)) {
    expect(submitAnswer(userId, { puzzleId: p.id, answer: p.answer })).toMatchObject({ status: "correct", pointsAwarded: 10 });
  }
}

const order = (userId: string, category: "movies" | "countries") =>
  DIFFICULTY_SLUGS.map((d) => getPlayerLevel(userId, category, d).map((p) => p.id));

describe("resetCategory (category refresh)", () => {
  it("resets every difficulty in the refreshed category and leaves the other category untouched", async () => {
    const { id } = await makeUser("a@example.com");
    solve(id, "movies", "easy", 3);
    solve(id, "movies", "hard", 2);
    solve(id, "countries", "easy", 4);
    solve(id, "countries", "medium", 1);
    const countriesBefore = getProgress(id).categories.countries;
    const countriesOrder = order(id, "countries");
    const countriesPuzzles = DIFFICULTY_SLUGS.map((d) => getClientPuzzles(id, "countries", d));
    expect(getProgress(id).score).toBe(100);

    expect(resetCategory(id, "movies")).toEqual({ score: 50 });

    const after = getProgress(id);
    expect(after.categories.movies).toMatchObject({
      solved: 0,
      points: 0,
      levels: { easy: { solved: 0, points: 0 }, medium: { solved: 0, points: 0 }, hard: { solved: 0, points: 0 } },
    });
    expect(after.categories.countries).toEqual(countriesBefore);
    expect(order(id, "countries")).toEqual(countriesOrder);
    expect(DIFFICULTY_SLUGS.map((d) => getClientPuzzles(id, "countries", d))).toEqual(countriesPuzzles);
    for (const d of DIFFICULTY_SLUGS) {
      const puzzles = getClientPuzzles(id, "movies", d);
      expect(puzzles).toHaveLength(10);
      expect(puzzles.every((p) => !p.solved && !("answer" in p))).toBe(true);
    }
  });

  it("works the other way round: refreshing Countries leaves Movies untouched", async () => {
    const { id } = await makeUser("a@example.com");
    solve(id, "movies", "medium", 2);
    solve(id, "countries", "hard", 3);
    const moviesBefore = getProgress(id).categories.movies;
    const moviesOrder = order(id, "movies");

    expect(resetCategory(id, "countries")).toEqual({ score: 20 });
    expect(getProgress(id).categories.movies).toEqual(moviesBefore);
    expect(getProgress(id).categories.countries.solved).toBe(0);
    expect(order(id, "movies")).toEqual(moviesOrder);
  });

  it("reshuffles each level into a new order on every refresh, keeping the same 10 puzzles per level", async () => {
    const { id } = await makeUser("a@example.com");
    let previous = order(id, "movies");
    for (let i = 0; i < 5; i++) {
      resetCategory(id, "movies");
      const next = order(id, "movies");
      DIFFICULTY_SLUGS.forEach((d, j) => {
        expect(next[j], `${d} order should change`).not.toEqual(previous[j]);
        expect(next[j]).toHaveLength(10);
        expect([...next[j]].sort()).toEqual(getLevel("movies", d).map((p) => p.id).sort());
      });
      previous = next;
    }
  });

  it("keeps the shuffled order stable between visits until the next refresh", async () => {
    const { id } = await makeUser("a@example.com");
    resetCategory(id, "countries");
    expect(order(id, "countries")).toEqual(order(id, "countries"));
  });

  it("treats the category as never played: points can be earned again after a refresh", async () => {
    const { id } = await makeUser("a@example.com");
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "Lion King" })).toMatchObject({ pointsAwarded: 10 });
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "Lion King" })).toMatchObject({ pointsAwarded: 0 });
    resetCategory(id, "movies");
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "Lion King" })).toMatchObject({
      status: "correct",
      pointsAwarded: 10,
      alreadySolved: false,
      score: 10,
    });
    // ...and duplicate points are still blocked within the new round (AT-11).
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "Lion King" })).toMatchObject({ pointsAwarded: 0 });
  });

  it("only touches the given player's data", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");
    solve(a.id, "movies", "easy", 2);
    solve(b.id, "movies", "easy", 3);
    const bOrder = order(b.id, "movies");
    resetCategory(a.id, "movies");
    expect(getProgress(b.id).score).toBe(30);
    expect(order(b.id, "movies")).toEqual(bOrder);
  });
});

function refresh(body: unknown, token?: string, contentType = "application/json") {
  return REFRESH(
    new NextRequest("http://localhost:3000/api/game/refresh", {
      method: "POST",
      headers: { "Content-Type": contentType, ...(token ? { cookie: `guessmoji_session=${token}` } : {}) },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/game/refresh", () => {
  it("requires a logged-in, verified user", async () => {
    expect((await refresh({ category: "movies" })).status).toBe(401);
    expect((await refresh({ category: "movies" }, "forged")).status).toBe(401);
  });

  it("rejects unknown categories and non-JSON requests without changing anything", async () => {
    const a = await makeUser("a@example.com");
    solve(a.id, "movies", "easy", 1);
    for (const category of ["sports", "", undefined, 1, "__proto__"]) {
      expect((await refresh({ category }, a.token)).status).toBe(400);
    }
    expect((await refresh({ category: "movies" }, a.token, "text/plain")).status).toBe(415);
    expect(getProgress(a.id).score).toBe(10);
  });

  it("resets the session user's category only, ignoring any userId in the body", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");
    solve(a.id, "movies", "easy", 1);
    solve(a.id, "countries", "easy", 1);
    solve(b.id, "movies", "easy", 2);

    const res = await refresh({ category: "movies", userId: b.id }, a.token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ category: "movies", score: 10 });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(getProgress(a.id).categories.countries.solved).toBe(1);
    expect(getProgress(b.id).score).toBe(20);
  });
});
