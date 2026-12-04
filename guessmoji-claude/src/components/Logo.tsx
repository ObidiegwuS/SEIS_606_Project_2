import Link from "next/link";
import styles from "./Logo.module.css";

type LogoProps = {
  size?: "md" | "lg";
  asLink?: boolean;
  /** Where the logo links to. Logged-in screens pass "/home". */
  href?: string;
  /** Accessible name and tooltip for the link. */
  label?: string;
};

export function Logo({ size = "md", asLink = true, href = "/", label = "GuessMoji home" }: LogoProps) {
  const content = (
    <>
      <span className={styles.mark} aria-hidden="true">🎬🌍</span>
      <span className={styles.word}>
        Guess<span className={styles.accent}>Moji</span>
      </span>
    </>
  );
  const className = `${styles.logo} ${size === "lg" ? styles.lg : ""}`;
  return asLink ? (
    <Link href={href} className={className} aria-label={label} title={label}>
      {content}
    </Link>
  ) : (
    <span className={className}>{content}</span>
  );
}
