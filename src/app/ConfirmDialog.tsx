import { useEffect, useId, useRef } from "react";

export type ConfirmQuestion = {
  title: string;
  message: string;
  details?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "normal" | "danger";
};

/**
 * The old app's confirmDialog() (js/utils.js), with its classes so css/styles.css applies:
 * Escape or a click outside cancels, Tab moves between the two buttons only, and a danger
 * question starts on the safe button. Focus goes back to where it was.
 */
export function ConfirmDialog({
  question,
  onAnswer,
}: {
  question: ConfirmQuestion;
  onAnswer: (confirmed: boolean) => void;
}) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const danger = question.tone === "danger";
  const answer = useRef(onAnswer);
  useEffect(() => {
    answer.current = onAnswer;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (danger ? cancel.current : confirm.current)?.focus();
    const onKeydown = (event: KeyboardEvent) => {
      // The page also listens for keys, such as Escape on its own boxes.
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        answer.current(false);
      } else if (event.key === "Tab") {
        event.preventDefault();
        const buttons = [cancel.current, confirm.current].filter(
          (button): button is HTMLButtonElement => Boolean(button),
        );
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.shiftKey ? -1 : 1;
        buttons[(index + step + buttons.length) % buttons.length]?.focus();
      }
    };
    window.addEventListener("keydown", onKeydown, true);
    return () => {
      window.removeEventListener("keydown", onKeydown, true);
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [danger]);

  return (
    <div
      className="confirm-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onAnswer(false);
      }}
    >
      <div
        className={`confirm-dialog${danger ? " is-danger" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}Title`}
        aria-describedby={`${id}Message`}
      >
        <div className="confirm-dialog-heading">
          {danger && (
            <span className="confirm-dialog-icon" aria-hidden="true">
              ⚠
            </span>
          )}
          <h2 id={`${id}Title`}>{question.title}</h2>
        </div>
        <div id={`${id}Message`}>
          <p>{question.message}</p>
          {question.details && <p className="confirm-dialog-details">{question.details}</p>}
        </div>
        <div className="confirm-dialog-actions">
          {question.cancelLabel !== undefined && (
            <button
              ref={cancel}
              type="button"
              className="confirm-dialog-button is-cancel"
              onClick={() => onAnswer(false)}
            >
              {question.cancelLabel}
            </button>
          )}
          <button
            ref={confirm}
            type="button"
            className="confirm-dialog-button is-confirm"
            onClick={() => onAnswer(true)}
          >
            {question.confirmLabel ?? "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
