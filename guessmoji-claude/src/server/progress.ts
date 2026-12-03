import "server-only";
import { matchesAnswer, isBlankAnswer, MAX_ANSWER_LENGTH } from "@/lib/game/answers";
import { CATEGORY_SLUGS, POINTS_PER_PUZZLE, type CategorySlug } from "@/lib/game/categories";
import { DIFFICULTY_SLUGS, type DifficultySlug } from "@/lib/game/difficulties";
import { getDb } from "./db";
import { findPuzzle, getCollection, getLevel } from "./puzzles";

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

/** The 10 puzzles for one category and difficulty, as this player sees them. */
export function getClientPuzzles(userId: string, category: CategorySlug, difficulty: DifficultySlug): ClientPuzzle[] {
  const solved = getSolvedIds(userId, category);
  return getLevel(category, difficulty).map((p) => ({
    id: p.id,
    emojis: p.emojis,
    hint: p.hint,
    solved: solved.has(p.id),
    ...(solved.has(p.id) ? { answer: p.answer } : {}),
  }));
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
