import Link from "next/link";
import { logoutAction } from "@/lib/auth/actions";
import { Button } from "./Button";
import { Logo } from "./Logo";
import styles from "./AppHeader.module.css";

type Props = {
  email: string;
  score: number;
  /** Optional "← …" link to the previous screen, e.g. { href: "/home", label: "Categories" }. */
  back?: { href: string; label: string };
};

/** Top bar for logged-in screens: logo (returns Home), optional back link, score, email, and Log Out. */
export function AppHeader({ email, score, back }: Props) {
  return (
    <header className={styles.bar}>
      <div className={styles.left}>
        <span className={styles.logo}>
          {/* Navigation only: returns to the Home Screen and keeps the session. */}
          <Logo href="/home" label="Return Home" />
        </span>
        {back && (
          <Link href={back.href} className={styles.back}>
            <span aria-hidden="true">←</span> {back.label}
          </Link>
        )}
      </div>
      <div className={styles.right}>
        <span className={styles.score} aria-label={`Total score: ${score} points`}>
          ⭐ <span data-testid="total-score">{score}</span> pts
        </span>
        <span className={styles.email} title={email}>
          {email}
        </span>
        <form action={logoutAction} className={styles.logout}>
          <Button type="submit" variant="secondary">
            Log Out
          </Button>
        </form>
      </div>
    </header>
  );
}
