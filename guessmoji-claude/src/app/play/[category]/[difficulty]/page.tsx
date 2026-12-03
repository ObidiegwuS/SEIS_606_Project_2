import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { GameBoard } from "@/components/GameBoard";
import { getCurrentUser } from "@/lib/auth/session";
import { CATEGORIES, isCategory } from "@/lib/game/categories";
import { DIFFICULTIES, isDifficulty } from "@/lib/game/difficulties";
import { getClientPuzzles, getProgress } from "@/server/progress";
import styles from "../play.module.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ category: string; difficulty: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category, difficulty } = await params;
  if (!isCategory(category) || !isDifficulty(difficulty)) return { title: "Game" };
  return { title: `${CATEGORIES[category].name} – ${DIFFICULTIES[difficulty].name}` };
}

/** The game for one category at one difficulty. One GameBoard serves every level. */
export default async function PlayLevelPage({ params }: Props) {
  const { category, difficulty } = await params;
  if (!isCategory(category) || !isDifficulty(difficulty)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/play/${category}/${difficulty}`)}`);

  const meta = CATEGORIES[category];
  const level = DIFFICULTIES[difficulty];
  const progress = getProgress(user.id);
  const levelsHref = `/play/${category}`;

  return (
    <div className={styles.shell}>
      <AppHeader email={user.email} score={progress.score} back={{ href: levelsHref, label: "Difficulty" }} />
      <main id="main" className={styles.main}>
        <header className={styles.heading}>
          <p className={styles.visual} aria-hidden="true">
            {meta.visual}
          </p>
          <h1 className={styles.title}>{meta.name}</h1>
          <p className={styles.levelTag} data-testid="level-tag">
            <span aria-hidden="true">{level.icon}</span> {level.name} level
          </p>
          <p className={styles.description}>{meta.description}</p>
        </header>
        <GameBoard
          key={`${category}/${difficulty}`}
          categoryName={meta.name}
          levelName={level.name}
          levelsHref={levelsHref}
          puzzles={getClientPuzzles(user.id, category, difficulty)}
        />
      </main>
    </div>
  );
}
