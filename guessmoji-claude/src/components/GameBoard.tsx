"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { isBlankAnswer, MAX_ANSWER_LENGTH } from "@/lib/game/answers";
import { POINTS_PER_PUZZLE } from "@/lib/game/categories";
import { checkAnswer, revealAnswer } from "@/lib/game/client";
import { Button, ButtonLink } from "./Button";
import { FormAlert } from "./FormAlert";
import { TextField } from "./TextField";
import styles from "./GameBoard.module.css";

/** revealed: the player chose to see the answer, so this puzzle earns no points until its category is refreshed. */
export type BoardPuzzle = { id: string; emojis: string; hint: string; solved: boolean; revealed: boolean; answer?: string };

/** A puzzle is "done" for this round once it is solved or its answer has been revealed. */
const isDone = (p: BoardPuzzle) => p.solved || p.revealed;

/** The player's last submitted answer to a puzzle in this round, kept for the review screen. */
type Guess = { text: string; correct: boolean };

type Feedback =
  | { tone: "success"; text: string }
  | { tone: "error"; text: string; loginLink?: boolean }
  | null;

type Props = {
  categoryName: string;
  /** e.g. "Easy". Shown in the board's label and on the results screen. */
  levelName: string;
  /** Difficulty selection screen for this category. */
  levelsHref: string;
  puzzles: BoardPuzzle[];
};

/**
 * Plays one level (one category at one difficulty). The first round picks up
 * saved progress; "Replay level" starts a fresh round with every clue hidden
 * again. Points still come only from the server, which awards each puzzle once.
 * After a wrong answer the player may reveal the answer, which gives up that
 * puzzle's points until they refresh the category.
 */
export function GameBoard({ categoryName, levelName, levelsHref, puzzles: initial }: Props) {
  const router = useRouter();
  const [puzzles, setPuzzles] = useState(initial);
  const [index, setIndex] = useState(() => Math.max(0, initial.findIndex((p) => !isDone(p))));
  // A level with nothing left to play opens on its results screen.
  const [finished, setFinished] = useState(() => initial.length > 0 && initial.every(isDone));
  const [roundPoints, setRoundPoints] = useState(0);
  const [round, setRound] = useState(1);
  const [reviewing, setReviewing] = useState(false);
  const [guesses, setGuesses] = useState<Record<string, Guess>>({});
  const [answer, setAnswer] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Reveal is offered only after a wrong answer to the puzzle on screen, and asks for confirmation.
  const [missed, setMissed] = useState(false);
  const [confirmingReveal, setConfirmingReveal] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const revealButtonRef = useRef<HTMLButtonElement>(null);
  const hintId = useId();

  const puzzle = puzzles[index];
  const solvedCount = puzzles.filter((p) => p.solved).length;
  const revealedCount = puzzles.filter((p) => p.revealed).length;
  const allSolved = puzzles.length > 0 && solvedCount === puzzles.length;
  const isLast = index === puzzles.length - 1;

  function goTo(next: number) {
    setIndex(next);
    setAnswer("");
    setFieldError(undefined);
    setFeedback(null);
    setHintOpen(false);
    setMissed(false);
    setConfirmingReveal(false);
  }

  function finish() {
    goTo(index);
    setReviewing(false);
    setFinished(true);
  }

  /** From the review screen, go back into the game at one puzzle (e.g. to try a skipped one). */
  function openPuzzle(i: number) {
    setReviewing(false);
    setFinished(false);
    goTo(i);
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }

  /**
   * New round: every clue hidden again, round score back to zero. Saved progress is untouched,
   * and revealed puzzles still earn no points (the server remembers the reveal).
   */
  function replay() {
    setPuzzles((prev) => prev.map(({ answer: _answer, ...p }) => ({ ...p, solved: false, revealed: false })));
    setRoundPoints(0);
    setGuesses({});
    setReviewing(false);
    setFinished(false);
    setRound((r) => r + 1);
    goTo(0);
  }

  // Put the cursor in the answer box whenever a new unsolved puzzle is shown.
  useEffect(() => {
    if (puzzle && !isDone(puzzle) && !finished) inputRef.current?.focus({ preventScroll: true });
  }, [index, round]); // eslint-disable-line react-hooks/exhaustive-deps

  // Move focus to the results or review heading so screen readers announce it.
  useEffect(() => {
    if (!finished) return;
    (reviewing ? reviewRef : resultsRef).current?.focus({ preventScroll: true });
  }, [finished, reviewing]);

  // Keyboard and screen-reader users land on the confirmation's main button when it opens.
  useEffect(() => {
    if (confirmingReveal) confirmRef.current?.focus();
  }, [confirmingReveal]);

  function markPuzzle(id: string, change: Partial<BoardPuzzle>) {
    setPuzzles((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)));
  }

  async function onReveal() {
    if (revealing || !puzzle) return;
    setRevealing(true);
    const res = await revealAnswer(puzzle.id);
    setRevealing(false);
    if (!res.ok) {
      setFeedback({ tone: "error", text: res.message, loginLink: res.status === 401 });
      return;
    }
    // Already solved earlier (e.g. during a replay): the points stay and nothing is locked.
    markPuzzle(puzzle.id, res.solved ? { solved: true, answer: res.answer } : { revealed: true, answer: res.answer });
    setConfirmingReveal(false);
    setMissed(false);
    setFeedback(null);
    requestAnimationFrame(() => nextRef.current?.focus());
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || !puzzle) return;
    setFeedback(null);
    if (isBlankAnswer(answer)) {
      setFieldError("Enter an answer before submitting.");
      inputRef.current?.focus();
      return;
    }
    setFieldError(undefined);
    setSubmitting(true);
    const res = await checkAnswer(puzzle.id, answer);
    setSubmitting(false);
    if (res.ok) {
      const guess = { text: answer.trim(), correct: res.result !== "incorrect" };
      setGuesses((g) => ({ ...g, [puzzle.id]: guess }));
    }

    if (!res.ok) {
      setFeedback({ tone: "error", text: res.message, loginLink: res.status === 401 });
      return;
    }
    if (res.result === "incorrect") {
      setFeedback({ tone: "error", text: "Not quite — try again. No points awarded." });
      setMissed(true);
      inputRef.current?.select();
      return;
    }
    if (res.result === "revealed") {
      markPuzzle(puzzle.id, { revealed: true, answer: res.answer });
      setMissed(false);
      setConfirmingReveal(false);
      setFeedback({
        tone: "success",
        text: `Correct, but you revealed this answer earlier, so no points. The answer is ${res.answer}.`,
      });
      requestAnimationFrame(() => nextRef.current?.focus());
      return;
    }

    markPuzzle(puzzle.id, { solved: true, answer: res.answer });
    setMissed(false);
    setConfirmingReveal(false);
    setRoundPoints((pts) => pts + res.pointsAwarded);
    setFeedback({
      tone: "success",
      text:
        res.result === "correct"
          ? `Correct! +${res.pointsAwarded} points. The answer is ${res.answer}.`
          : `Correct — you already solved this one, so no extra points. The answer is ${res.answer}.`,
    });
    router.refresh(); // updates the score in the header from the server
    requestAnimationFrame(() => nextRef.current?.focus());
  }

  if (!puzzle) {
    return <FormAlert tone="error">No puzzles are available at this level yet.</FormAlert>;
  }

  const boardLabel = `${categoryName} – ${levelName} puzzles`;

  if (finished && reviewing) {
    return (
      <section className={styles.board} aria-label={boardLabel}>
        <div className={styles.review}>
          <h2 ref={reviewRef} tabIndex={-1} className={styles.resultsTitle}>
            Review your answers
          </h2>
          <p className={styles.resultsLevel}>
            {categoryName} · {levelName} · {solvedCount} / {puzzles.length} correct
          </p>
          <ol className={styles.reviewList} aria-label="Your answers">
            {puzzles.map((p, i) => {
              const guess = guesses[p.id];
              const status = p.solved ? "Solved" : p.revealed ? "Revealed" : guess ? "Not solved" : "Skipped";
              return (
                <li key={p.id} className={styles.reviewItem} data-testid="review-item">
                  <div className={styles.reviewHead}>
                    <span className={styles.reviewNumber}>Puzzle {i + 1}</span>
                    <span
                      className={
                        p.solved ? styles.badge : p.revealed ? styles.revealedBadge : styles.unsolvedBadge
                      }
                    >
                      {p.solved ? "✓ " : p.revealed ? "👁 " : ""}
                      {status}
                    </span>
                  </div>
                  <p className={styles.reviewEmojis} aria-label={`Emoji clue: ${p.emojis}`}>
                    {p.emojis}
                  </p>
                  {guess && (
                    <p className={styles.reviewLine}>
                      Your answer: <strong>{guess.text}</strong>{" "}
                      <span className={guess.correct ? styles.guessRight : styles.guessWrong}>
                        {guess.correct ? "✓ correct" : "✗ incorrect"}
                      </span>
                    </p>
                  )}
                  {isDone(p) ? (
                    <p className={styles.reviewLine}>
                      Correct answer: <strong>{p.answer}</strong>
                    </p>
                  ) : (
                    <div className={styles.reviewActions}>
                      <p className={styles.reviewHidden}>The answer stays hidden until you solve or reveal it.</p>
                      <Button variant="secondary" onClick={() => openPuzzle(i)}>
                        Try puzzle {i + 1}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className={styles.resultsActions}>
            <Button onClick={() => setReviewing(false)}>← Back to results</Button>
          </div>
        </div>
      </section>
    );
  }

  if (finished) {
    const unearned = solvedCount * POINTS_PER_PUZZLE - roundPoints;
    return (
      <section className={styles.board} aria-label={boardLabel}>
        <div className={styles.results}>
          <h2 ref={resultsRef} tabIndex={-1} className={styles.resultsTitle}>
            {allSolved ? "🎉 Level complete!" : "Level finished"}
          </h2>
          <p className={styles.resultsLevel}>
            {categoryName} · {levelName}
          </p>
          <p className={styles.finalScore} data-testid="final-score">
            {solvedCount} / {puzzles.length}
            <span className={styles.finalScoreLabel}>correct</span>
          </p>
          <p className={styles.roundPoints}>
            +{roundPoints} points earned this round
          </p>
          {unearned > 0 && (
            <p className={styles.resultsNote}>
              Points are only awarded the first time you solve each puzzle.
            </p>
          )}
          {revealedCount > 0 && (
            <p className={styles.resultsNote} data-testid="revealed-count">
              {revealedCount} {revealedCount === 1 ? "answer was" : "answers were"} revealed and earned no points.
              Refresh {categoryName} on the categories screen to play {revealedCount === 1 ? "it" : "them"} for points
              again.
            </p>
          )}
          <div className={styles.resultsActions}>
            <Button onClick={() => setReviewing(true)}>Review answers</Button>
            <Button variant="secondary" onClick={replay}>
              Replay level
            </Button>
            <ButtonLink href={levelsHref} variant="secondary">
              Choose difficulty
            </ButtonLink>
            <ButtonLink href="/home" variant="secondary">
              Back to categories
            </ButtonLink>
          </div>
        </div>
      </section>
    );
  }

  const showResultsNext = isLast || allSolved;

  return (
    <section className={styles.board} aria-label={boardLabel}>
      <div className={styles.meta}>
        <p className={styles.counter}>
          Puzzle {index + 1} of {puzzles.length}
        </p>
        <p className={styles.solvedCount}>
          {solvedCount} of {puzzles.length} solved · +{roundPoints} pts this round
        </p>
      </div>

      <div className={styles.card}>
        <p className={styles.clueLabel} id="clue-label">
          Emoji clue
        </p>
        <p className={styles.emojis} aria-labelledby="clue-label" data-testid="emoji-clue">
          {puzzle.emojis}
        </p>

        {puzzle.solved ? (
          <p className={styles.solved}>
            <span className={styles.badge}>✓ Solved</span> The answer is <strong>{puzzle.answer}</strong>.
          </p>
        ) : puzzle.revealed ? (
          <div className={styles.revealed} data-testid="revealed-answer">
            <p className={styles.solved}>
              <span className={styles.revealedBadge}>👁 Revealed</span> The answer is <strong>{puzzle.answer}</strong>.
            </p>
            <p className={styles.revealedNote}>
              No points for this puzzle. Refresh {categoryName} on the categories screen to play it for points again.
            </p>
          </div>
        ) : (
          <form className={styles.form} onSubmit={onSubmit} noValidate aria-label="Submit your answer">
            <TextField
              ref={inputRef}
              label="Your answer"
              name="answer"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              maxLength={MAX_ANSWER_LENGTH}
              value={answer}
              error={fieldError}
              onChange={(e) => {
                setAnswer(e.target.value);
                if (fieldError) setFieldError(undefined);
              }}
            />
            <Button type="submit" fullWidth loading={submitting} loadingText="Checking…">
              Submit Answer
            </Button>
          </form>
        )}

        {feedback && (
          <FormAlert tone={feedback.tone}>
            {feedback.text}
            {feedback.tone === "error" && feedback.loginLink && (
              <>
                {" "}
                <Link href="/login">Log in</Link>
              </>
            )}
          </FormAlert>
        )}

        {missed && !isDone(puzzle) && !confirmingReveal && (
          <div className={styles.revealBox}>
            <button
              ref={revealButtonRef}
              type="button"
              className={styles.revealToggle}
              onClick={() => setConfirmingReveal(true)}
            >
              👁 Reveal answer
            </button>
          </div>
        )}

        {confirmingReveal && !isDone(puzzle) && (
          <div className={styles.revealConfirm} role="group" aria-labelledby="reveal-warning">
            <p id="reveal-warning" className={styles.revealWarning}>
              Reveal the answer? You won&apos;t be able to earn points for this puzzle unless you refresh the{" "}
              {categoryName} category.
            </p>
            <div className={styles.revealActions}>
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirmingReveal(false);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                disabled={revealing}
              >
                Keep trying
              </Button>
              <Button ref={confirmRef} onClick={onReveal} loading={revealing} loadingText="Revealing…">
                Reveal answer
              </Button>
            </div>
          </div>
        )}

        <div className={styles.hintBox}>
          <button
            type="button"
            className={styles.hintToggle}
            aria-expanded={hintOpen}
            aria-controls={hintId}
            onClick={() => setHintOpen((o) => !o)}
          >
            {hintOpen ? "Hide hint" : "💡 Show hint"}
          </button>
          <p id={hintId} className={styles.hint} hidden={!hintOpen}>
            {puzzle.hint}
          </p>
        </div>
      </div>

      <nav className={styles.nav} aria-label="Puzzle navigation">
        <Button variant="secondary" onClick={() => goTo(index - 1)} disabled={index === 0}>
          ← Previous
        </Button>
        <Button
          ref={nextRef}
          variant={isDone(puzzle) ? "primary" : "secondary"}
          onClick={() => (showResultsNext ? finish() : goTo(index + 1))}
        >
          {showResultsNext ? "See results →" : isDone(puzzle) ? "Next puzzle →" : "Skip →"}
        </Button>
      </nav>
      <p className={styles.points}>Each new puzzle you solve earns {POINTS_PER_PUZZLE} points.</p>
    </section>
  );
}
