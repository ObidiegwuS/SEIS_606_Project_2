// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/server/mailer", () => ({ sendVerificationEmail: vi.fn(), sendPasswordResetEmail: vi.fn() }));

const { closeDb, getDb } = await import("@/server/db");
const { hashPassword } = await import("@/server/password");
const { createSession } = await import("@/server/sessions");
const { getClientPuzzles, getProgress, resetCategory, revealAnswer, submitAnswer } = await import("@/server/progress");
const { findPuzzle } = await import("@/server/puzzles");
const { POST: ANSWER } = await import("@/app/api/game/answer/route");
const { POST: REVEAL } = await import("@/app/api/game/reveal/route");

async function makeUser(email: string) {
  const id = crypto.randomUUID();
  getDb()
    .prepare("INSERT INTO users (id, email, password_hash, email_verified) VALUES (?, ?, ?, 1)")
    .run(id, email, await hashPassword("Emoji#2026"));
  return { id, token: createSession(id).token };
}

function call(route: typeof REVEAL, path: string, body: unknown, token?: string, contentType = "application/json") {
  return route(
    new NextRequest(`http://localhost:3000${path}`, {
      method: "POST",
      headers: { "Content-Type": contentType, ...(token ? { cookie: `guessmoji_session=${token}` } : {}) },
      body: JSON.stringify(body),
    }),
  );
}

const answerOf = (id: string) => findPuzzle(id)!.answer;
const clientPuzzle = (userId: string, id: string) =>
  getClientPuzzles(userId, findPuzzle(id)!.category, findPuzzle(id)!.difficulty).find((p) => p.id === id)!;

beforeEach(() => {
  process.env.DATABASE_PATH = ":memory:";
});
afterEach(() => closeDb());

describe("revealAnswer", () => {
  it("shows the answer and marks the puzzle revealed, not solved", async () => {
    const { id } = await makeUser("a@example.com");
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: "Bambi" })).toMatchObject({ status: "incorrect" });

    expect(revealAnswer(id, { puzzleId: "movie-001" })).toEqual({
      status: "ok",
      answer: answerOf("movie-001"),
      solved: false,
      score: 0,
    });
    expect(clientPuzzle(id, "movie-001")).toMatchObject({ solved: false, revealed: true, answer: answerOf("movie-001") });
    expect(getProgress(id).categories.movies.levels.easy.solved).toBe(0);
  });

  it("stops the puzzle from earning points: a correct answer afterwards scores 0 and isn't marked solved", async () => {
    const { id } = await makeUser("a@example.com");
    revealAnswer(id, { puzzleId: "movie-001" });

    expect(submitAnswer(id, { puzzleId: "movie-001", answer: answerOf("movie-001") })).toEqual({
      status: "revealed",
      answer: answerOf("movie-001"),
      score: 0,
    });
    expect(getProgress(id).score).toBe(0);
    expect(clientPuzzle(id, "movie-001").solved).toBe(false);
  });

  it("only locks the revealed puzzle; other puzzles still earn points", async () => {
    const { id } = await makeUser("a@example.com");
    revealAnswer(id, { puzzleId: "movie-001" });
    expect(submitAnswer(id, { puzzleId: "movie-002", answer: answerOf("movie-002") })).toMatchObject({
      status: "correct",
      pointsAwarded: 10,
    });
    expect(clientPuzzle(id, "movie-002")).toMatchObject({ solved: true, revealed: false });
  });

  it("keeps points already earned when a solved puzzle's answer is revealed (e.g. during a replay)", async () => {
    const { id } = await makeUser("a@example.com");
    submitAnswer(id, { puzzleId: "movie-001", answer: answerOf("movie-001") });
    expect(revealAnswer(id, { puzzleId: "movie-001" })).toMatchObject({ status: "ok", solved: true, score: 10 });
    expect(clientPuzzle(id, "movie-001")).toMatchObject({ solved: true, revealed: false });
    expect(getProgress(id).score).toBe(10);
  });

  it("still sends no answers for puzzles that are neither solved nor revealed", async () => {
    const { id } = await makeUser("a@example.com");
    revealAnswer(id, { puzzleId: "movie-001" });
    const others = getClientPuzzles(id, "movies", "easy").filter((p) => p.id !== "movie-001");
    expect(others.every((p) => !("answer" in p) && !p.revealed)).toBe(true);
  });

  it("is per player: one player's reveal doesn't affect another", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");
    revealAnswer(a.id, { puzzleId: "movie-001" });
    expect(clientPuzzle(b.id, "movie-001")).not.toHaveProperty("answer");
    expect(submitAnswer(b.id, { puzzleId: "movie-001", answer: answerOf("movie-001") })).toMatchObject({
      status: "correct",
      pointsAwarded: 10,
    });
  });

  it("rejects unknown puzzles", async () => {
    const { id } = await makeUser("a@example.com");
    for (const puzzleId of ["movie-999", "", undefined, 7]) {
      expect(revealAnswer(id, { puzzleId })).toEqual({ status: "unknown_puzzle" });
    }
  });
});

describe("refreshing a category clears its reveals", () => {
  it("lets a revealed puzzle earn points again after its category is refreshed", async () => {
    const { id } = await makeUser("a@example.com");
    revealAnswer(id, { puzzleId: "movie-001" });
    resetCategory(id, "movies");

    expect(clientPuzzle(id, "movie-001")).toMatchObject({ solved: false, revealed: false });
    expect(clientPuzzle(id, "movie-001")).not.toHaveProperty("answer");
    expect(submitAnswer(id, { puzzleId: "movie-001", answer: answerOf("movie-001") })).toMatchObject({
      status: "correct",
      pointsAwarded: 10,
    });
  });

  it("leaves reveals in the other category in place", async () => {
    const { id } = await makeUser("a@example.com");
    revealAnswer(id, { puzzleId: "movie-001" });
    revealAnswer(id, { puzzleId: "country-001" });
    resetCategory(id, "movies");

    expect(clientPuzzle(id, "country-001").revealed).toBe(true);
    expect(submitAnswer(id, { puzzleId: "country-001", answer: answerOf("country-001") })).toMatchObject({
      status: "revealed",
    });
  });
});

describe("POST /api/game/reveal", () => {
  it("requires a logged-in, verified user", async () => {
    expect((await call(REVEAL, "/api/game/reveal", { puzzleId: "movie-001" })).status).toBe(401);
    expect((await call(REVEAL, "/api/game/reveal", { puzzleId: "movie-001" }, "forged")).status).toBe(401);
  });

  it("rejects non-JSON requests and unknown puzzles without revealing anything", async () => {
    const a = await makeUser("a@example.com");
    expect((await call(REVEAL, "/api/game/reveal", { puzzleId: "movie-001" }, a.token, "text/plain")).status).toBe(415);
    expect((await call(REVEAL, "/api/game/reveal", { puzzleId: "nope" }, a.token)).status).toBe(404);
    expect(clientPuzzle(a.id, "movie-001").revealed).toBe(false);
  });

  it("reveals for the session's user only, ignoring any userId in the body", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");
    const res = await call(REVEAL, "/api/game/reveal", { puzzleId: "movie-001", userId: b.id }, a.token);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ answer: answerOf("movie-001"), solved: false, score: 0 });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(clientPuzzle(a.id, "movie-001").revealed).toBe(true);
    expect(clientPuzzle(b.id, "movie-001").revealed).toBe(false);
  });

  it("makes the answer route return 'revealed' with 0 points afterwards", async () => {
    const a = await makeUser("a@example.com");
    await call(REVEAL, "/api/game/reveal", { puzzleId: "movie-001" }, a.token);
    const res = await call(ANSWER, "/api/game/answer", { puzzleId: "movie-001", answer: answerOf("movie-001") }, a.token);
    expect(await res.json()).toEqual({ result: "revealed", pointsAwarded: 0, answer: answerOf("movie-001"), score: 0 });
  });
});
