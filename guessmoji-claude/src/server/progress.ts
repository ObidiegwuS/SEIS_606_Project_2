import "server-only";
import { matchesAnswer, isBlankAnswer, MAX_ANSWER_LENGTH } from "@/lib/game/answers";
import { CATEGORY_SLUGS, POINTS_PER_PUZZLE, type CategorySlug } from "@/lib/game/categories";
import { DIFFICULTY_SLUGS, type DifficultySlug } from "@/lib/game/difficulties";
import { getDb, transaction } from "./db";
import { findPuzzle, getCollection, getLevel, type Puzzle } from "./puzzles";
import { newSeed, seededShuffle } from "./shuffle";

/**
 * Player progress. Every function takes the *logged-in* user's id from the
 * session — never from the request body — so players can only read and
 * change their own progress (AT-13).
 */

export type LevelProgress = { solved: number; total: number; points: number };

export type CategoryProgress = LevelProgress & { levels: Record<DifficultySlug, LevelProgress> };

export type Progress = {
  score: number;
  categories: Record<CategorySlug, CategoryProgress>;
};

const emptyLevel = (total: number): LevelProgress => ({ solved: 0, total, points: 0 });

export function getProgress(userId: string): Progress {
  const rows = getDb()
    .prepare("SELECT puzzle_id, category, points FROM puzzle_completions WHERE user_id = ?")
    .all(userId) as { puzzle_id: string; category: string; points: number }[];

  const categories = {} as Record<CategorySlug, CategoryProgress>;
  for (const slug of CATEGORY_SLUGS) {
    const levels = {} as Record<DifficultySlug, LevelProgress>;
    for (const level of DIFFICULTY_SLUGS) levels[level] = emptyLevel(getLevel(slug, level).length);
    categories[slug] = { ...emptyLevel(getCollection(slug).length), levels };
  }

  let score = 0;
  for (const row of rows) {
    score += row.points;
    const category = categories[row.category as CategorySlug];
    if (!category) continue;
    category.solved += 1;
    category.points += row.points;
    const level = findPuzzle(row.puzzle_id)?.difficulty;
    if (level) {
      category.levels[level].solved += 1;
      category.levels[level].points += row.points;
    }
  }
  return { score, categories };
}

export function getSolvedIds(userId: string, category: CategorySlug): Set<string> {
  const rows = getDb()
    .prepare("SELECT puzzle_id FROM puzzle_completions WHERE user_id = ? AND category = ?")
    .all(userId, category) as { puzzle_id: string }[];
  return new Set(rows.map((r) => r.puzzle_id));
}

/** What the browser is allowed to know about a puzzle. The answer is only included once solved. */
export type ClientPuzzle = { id: string; emojis: string; hint: string; solved: boolean; answer?: string };

/** The player's shuffle seed for a category, or null if they have never refreshed it. */
function getShuffleSeed(userId: string, category: CategorySlug): number | null {
  const row = getDb()
    .prepare("SELECT shuffle_seed FROM category_state WHERE user_id = ? AND category = ?")
    .get(userId, category) as { shuffle_seed: number } | undefined;
  return row?.shuffle_seed ?? null;
}

function orderLevel(category: CategorySlug, difficulty: DifficultySlug, seed: number | null): Puzzle[] {
  const puzzles = getLevel(category, difficulty);
  return seed === null ? puzzles : seededShuffle(puzzles, seed, `${category}/${difficulty}`);
}

/** The 10 puzzles for one category and difficulty, in this player's order. */
export function getPlayerLevel(userId: string, category: CategorySlug, difficulty: DifficultySlug): Puzzle[] {
  return orderLevel(category, difficulty, getShuffleSeed(userId, category));
}

/** The 10 puzzles for one category and difficulty, as this player sees them. */
export function getClientPuzzles(userId: string, category: CategorySlug, difficulty: DifficultySlug): ClientPuzzle[] {
  const solved = getSolvedIds(userId, category);
  return getPlayerLevel(userId, category, difficulty).map((p) => ({
    id: p.id,
    emojis: p.emojis,
    hint: p.hint,
    solved: solved.has(p.id),
    ...(solved.has(p.id) ? { answer: p.answer } : {}),
  }));
}

const sameOrder = (a: Puzzle[], b: Puzzle[]) => a.every((p, i) => p.id === b[i].id);

/** Picks a new seed whose order differs from the current one at every difficulty level. */
function pickNewSeed(category: CategorySlug, current: number | null): number {
  const before = DIFFICULTY_SLUGS.map((d) => orderLevel(category, d, current));
  for (let attempt = 0; attempt < 20; attempt++) {
    const seed = newSeed();
    if (DIFFICULTY_SLUGS.every((d, i) => !sameOrder(orderLevel(category, d, seed), before[i]))) return seed;
  }
  throw new Error("Could not pick a new puzzle order"); // 1-in-3.6-million odds, 20 times in a row
}

/**
 * Refreshes one category for one player, as if they had never played it:
 * deletes every solved puzzle (and the points it earned) in that category at
 * all three difficulty levels, and reshuffles the category's puzzle order.
 * Other categories are not touched. Wrong answers are never stored, so there
 * is nothing else to clear.
 */
export function resetCategory(userId: string, category: CategorySlug, now = Date.now()): { score: number } {
  transaction((db) => {
    db.prepare("DELETE FROM puzzle_completions WHERE user_id = ? AND category = ?").run(userId, category);
    const seed = pickNewSeed(category, getShuffleSeed(userId, category));
    db.prepare(
      `INSERT INTO category_state (user_id, category, shuffle_seed, refreshed_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, category) DO UPDATE SET shuffle_seed = excluded.shuffle_seed, refreshed_at = excluded.refreshed_at`,
    ).run(userId, category, seed, now);
  });
  return { score: getProgress(userId).score };
}

export type AnswerOutcome =
  | { status: "blank" }
  | { status: "too_long" }
  | { status: "unknown_puzzle" }
  | { status: "incorrect"; score: number }
  | { status: "correct"; pointsAwarded: number; alreadySolved: boolean; answer: string; score: number };

export function submitAnswer(userId: string, input: unknown, now = Date.now()): AnswerOutcome {
  const body = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const puzzleId = typeof body.puzzleId === "string" ? body.puzzleId : "";
  const guess = typeof body.answer === "string" ? body.answer : "";

  if (isBlankAnswer(guess)) return { status: "blank" };
  if (guess.length > MAX_ANSWER_LENGTH) return { status: "too_long" };
  const puzzle = findPuzzle(puzzleId);
  if (!puzzle) return { status: "unknown_puzzle" };

  if (!matchesAnswer(guess, puzzle.answer, puzzle.accepted)) {
    return { status: "incorrect", score: getProgress(userId).score };
  }

  // INSERT OR IGNORE + primary key: a second correct answer can never add points.
  const { changes } = getDb()
    .prepare(
      `INSERT OR IGNORE INTO puzzle_completions (user_id, puzzle_id, category, points, completed_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(userId, puzzle.id, puzzle.category, POINTS_PER_PUZZLE, now);
  const awarded = Number(changes) === 1;

  return {
    status: "correct",
    pointsAwarded: awarded ? POINTS_PER_PUZZLE : 0,
    alreadySolved: !awarded,
    answer: puzzle.answer,
    score: getProgress(userId).score,
  };
}
