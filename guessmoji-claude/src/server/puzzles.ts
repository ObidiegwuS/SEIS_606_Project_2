import "server-only";
import countriesData from "@/data/puzzles/countries.json";
import moviesData from "@/data/puzzles/movies.json";
import { normalizeAnswer } from "@/lib/game/answers";
import { CATEGORY_SLUGS, type CategorySlug } from "@/lib/game/categories";
import { DIFFICULTY_SLUGS, isDifficulty, PUZZLES_PER_LEVEL, type DifficultySlug } from "@/lib/game/difficulties";

/**
 * Puzzle collections — one file per category, each puzzle tagged with its
 * difficulty. Answers stay on the server; clients only ever receive the
 * emojis and hint (see getClientPuzzles).
 */
export type Puzzle = {
  id: string;
  category: CategorySlug;
  difficulty: DifficultySlug;
  emojis: string;
  answer: string;
  accepted: string[];
  hint: string;
};

type RawPuzzle = Omit<Puzzle, "category" | "difficulty"> & { difficulty: string };
type RawCollection = { category: string; puzzles: RawPuzzle[] };

/** Loads one category file and checks its shape, so a bad edit fails at startup instead of mid-game. */
export function loadCollection(raw: RawCollection, category: CategorySlug): Puzzle[] {
  if (raw.category !== category) throw new Error(`Puzzle file for ${category} has category ${raw.category}`);

  const puzzles = raw.puzzles.map((p): Puzzle => {
    if (!isDifficulty(p.difficulty)) throw new Error(`Puzzle ${p.id} has unknown difficulty "${p.difficulty}"`);
    return { ...p, category, difficulty: p.difficulty };
  });

  for (const level of DIFFICULTY_SLUGS) {
    const count = puzzles.filter((p) => p.difficulty === level).length;
    if (count !== PUZZLES_PER_LEVEL) {
      throw new Error(`${category}/${level} has ${count} puzzles; expected ${PUZZLES_PER_LEVEL}`);
    }
  }

  // No question may appear twice in a category, at any difficulty.
  const answers = new Map<string, string>();
  for (const p of puzzles) {
    const key = normalizeAnswer(p.answer);
    const clash = answers.get(key);
    if (clash) throw new Error(`Puzzles ${clash} and ${p.id} in ${category} share the answer "${p.answer}"`);
    answers.set(key, p.id);
  }
  return puzzles;
}

const COLLECTIONS: Record<CategorySlug, Puzzle[]> = {
  movies: loadCollection(moviesData, "movies"),
  countries: loadCollection(countriesData, "countries"),
};

const BY_ID = new Map<string, Puzzle>();
for (const slug of CATEGORY_SLUGS) {
  for (const puzzle of COLLECTIONS[slug]) {
    if (BY_ID.has(puzzle.id)) throw new Error(`Duplicate puzzle id ${puzzle.id}`);
    BY_ID.set(puzzle.id, puzzle);
  }
}

/** Every puzzle in a category, all difficulties. */
export function getCollection(category: CategorySlug): Puzzle[] {
  return COLLECTIONS[category];
}

/** The puzzles for one category at one difficulty, in play order. */
export function getLevel(category: CategorySlug, difficulty: DifficultySlug): Puzzle[] {
  return COLLECTIONS[category].filter((p) => p.difficulty === difficulty);
}

export function findPuzzle(id: string): Puzzle | undefined {
  return BY_ID.get(id);
}
