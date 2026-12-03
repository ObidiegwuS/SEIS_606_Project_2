import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { ButtonLink } from "@/components/Button";
import { getCurrentUser } from "@/lib/auth/session";
import { CATEGORIES, isCategory } from "@/lib/game/categories";
import { DIFFICULTIES, DIFFICULTY_SLUGS } from "@/lib/game/difficulties";
import { getProgress } from "@/server/progress";
import styles from "./play.module.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ category: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  return { title: isCategory(category) ? `${CATEGORIES[category].name} – Choose a difficulty` : "Game" };
}

/** Difficulty selection — shown after picking a category, before the game starts. */
export default async function DifficultyPage({ params }: Props) {
  const { category } = await params;
  if (!isCategory(category)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/play/${category}`)}`);

  const meta = CATEGORIES[category];
  const progress = getProgress(user.id);
  const levels = progress.categories[category].levels;

  return (
    <div className={styles.shell}>
      <AppHeader email={user.email} score={progress.score} back={{ href: "/home", label: "Categories" }} />
      <main id="main" className={styles.main}>
        <header className={styles.heading}>
          <p className={styles.visual} aria-hidden="true">
            {meta.visual}
          </p>
          <h1 className={styles.title}>{meta.name}</h1>
          <p className={styles.description}>Choose a difficulty. Each level has 10 puzzles.</p>
        </header>

        <ul className={styles.levels} aria-label={`${meta.name} difficulty levels`}>
          {DIFFICULTY_SLUGS.map((slug) => {
            const level = DIFFICULTIES[slug];
            const { solved, total } = levels[slug];
            return (
              <li key={slug}>
                <article className={styles.level} aria-labelledby={`${slug}-title`}>
                  <div className={styles.levelText}>
                    <h2 id={`${slug}-title`} className={styles.levelTitle}>
                      <span aria-hidden="true">{level.icon}</span> {level.name}
                    </h2>
                    <p className={styles.levelDescription}>{level.description}</p>
                    <div className={styles.progress}>
                      <div
                        className={styles.bar}
                        role="progressbar"
                        aria-label={`${level.name} progress`}
                        aria-valuemin={0}
                        aria-valuemax={total}
                        aria-valuenow={solved}
                      >
                        <span style={{ width: `${total ? (solved / total) * 100 : 0}%` }} />
                      </div>
                      <p className={styles.progressText}>
                        {solved} of {total} solved
                      </p>
                    </div>
                  </div>
                  <ButtonLink href={`/play/${category}/${slug}`}>Play {level.name}</ButtonLink>
                </article>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
