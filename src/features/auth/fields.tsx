import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Shown under the field, in red, and read out with it. */
  error?: string;
  hint?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "id">;

/** The old login page's field: a label, its box, and its message under it (css/login.css). */
export function TextField({ label, value, onChange, error, hint, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-message`}
        {...input}
      />
      <small id={`${id}-message`} className={error ? "field-message" : "field-message is-hint"}>
        {error ?? hint}
      </small>
    </div>
  );
}

/** A password field with the old page's show/hide button. */
export function PasswordField({ label, value, onChange, error, hint, ...input }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="field password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-control">
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-message`}
          {...input}
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={`Show ${label.toLowerCase()}`}
          aria-pressed={shown}
          title={shown ? "Hide" : "Show"}
          onClick={() => setShown((now) => !now)}
        >
          <EyeIcon crossed={shown} />
        </button>
      </div>
      <small id={`${id}-message`} className={error ? "field-message" : "field-message is-hint"}>
        {error ?? hint}
      </small>
    </div>
  );
}

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path
        d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      {crossed && <path d="M4 20 20 4" stroke="currentColor" strokeWidth="2" />}
    </svg>
  );
}
