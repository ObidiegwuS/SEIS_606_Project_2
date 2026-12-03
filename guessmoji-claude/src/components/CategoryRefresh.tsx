"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import type { CategorySlug } from "@/lib/game/categories";
import { refreshCategory } from "@/lib/game/client";
import { Button } from "./Button";
import { FormAlert } from "./FormAlert";
import styles from "./CategoryRefresh.module.css";

export const REFRESH_CONFIRM_MESSAGE =
  "Are you sure you want to refresh this category? All questions, points, and progress for this category will be reset.";

type Props = { category: CategorySlug; categoryName: string };

/**
 * Circular-arrow button on a category card. Asks for confirmation, then resets
 * only this category (all three difficulties) for the logged-in player.
 */
export function CategoryRefresh({ category, categoryName }: Props) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pending = useRef(false); // blocks double submits before React re-renders
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const titleId = useId();
  const messageId = useId();

  function open() {
    setError(undefined);
    setDone(false);
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
    triggerRef.current?.focus();
  }

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    const res = await refreshCategory(category);
    pending.current = false;
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    close();
    setDone(true);
    router.refresh(); // reload progress and total score from the server
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        onClick={open}
        aria-label={`Refresh ${categoryName}`}
        title={`Refresh ${categoryName}`}
        aria-haspopup="dialog"
        disabled={busy}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <path
            d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <p className={styles.done} role="status">
        {done ? `${categoryName} has been refreshed.` : ""}
      </p>

      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onCancel={(e) => {
          if (pending.current) e.preventDefault(); // Escape can't interrupt a refresh in progress
          else triggerRef.current?.focus();
        }}
      >
        <h2 id={titleId} className={styles.title}>
          Refresh {categoryName}?
        </h2>
        <p id={messageId} className={styles.message}>
          {REFRESH_CONFIRM_MESSAGE}
        </p>
        {error && <FormAlert tone="error">{error}</FormAlert>}
        <div className={styles.actions}>
          <Button variant="secondary" onClick={close} disabled={busy} autoFocus>
            Cancel
          </Button>
          <Button onClick={confirm} loading={busy} loadingText="Refreshing…">
            Refresh
          </Button>
        </div>
      </dialog>
    </>
  );
}
