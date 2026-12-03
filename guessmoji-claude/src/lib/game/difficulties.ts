/** Difficulty levels inside each category. Display data only — safe to use in client components. */
export const DIFFICULTIES = {
  easy: {
    slug: "easy",
    name: "Easy",
    icon: "🟢",
    description: "Simple, straightforward clues for famous titles and places.",
  },
  medium: {
    slug: "medium",
    name: "Medium",
    icon: "🟡",
    description: "Trickier clues that take a bit more thought and knowledge.",
  },
  hard: {
    slug: "hard",
    name: "Hard",
    icon: "🔴",
    description: "Cryptic clues for classics and lesser-known places. Think it through!",
  },
} as const;

export type DifficultySlug = keyof typeof DIFFICULTIES;

/** Display order, easiest first. */
export const DIFFICULTY_SLUGS: readonly DifficultySlug[] = ["easy", "medium", "hard"];

export function isDifficulty(value: string): value is DifficultySlug {
  return Object.hasOwn(DIFFICULTIES, value);
}

/** Every category has exactly this many puzzles at each difficulty. */
export const PUZZLES_PER_LEVEL = 10;
