import { STORE } from "../config/store";

// The MERX wordmark from the brand files (merx-export/merx-logo-primary.svg), drawn inline so its
// colours come from the theme: the letters are --brand-wordmark and the X is --brand-x. Switching
// light and dark changes them at once, with no second picture to load.
export function MerxWordmark({ label, className }: { label: string; className?: string }) {
  return (
    <svg
      className={className ? `merx-wordmark ${className}` : "merx-wordmark"}
      viewBox="242 10 396 154"
      role="img"
      aria-label={label}
      focusable="false"
    >
      <title>{label}</title>
      <path
        data-letter="M"
        transform="translate(244.00 12.00) scale(1.5000)"
        d="M0,100V0H24L35,44L46,0H70V100H49V42L40,74H30L21,42V100Z"
        fill="var(--brand-wordmark)"
        fillRule="evenodd"
      />
      <path
        data-letter="E"
        transform="translate(361.00 12.00) scale(1.5000)"
        d="M0,0H50V19H22V40H45V59H22V81H50V100H0Z"
        fill="var(--brand-wordmark)"
        fillRule="evenodd"
      />
      <path
        data-letter="R"
        transform="translate(448.00 12.00) scale(1.5000)"
        d="M0,0H33Q56,0 56,29Q56,50 42,56L58,100H35L22,59V100H0ZM22,19V40H31Q35,40 35,29.5Q35,19 31,19Z"
        fill="var(--brand-wordmark)"
        fillRule="evenodd"
      />
      <path
        data-letter="X"
        transform="translate(547.00 12.00) scale(1.5000)"
        d="M0,0H23L29,30L35,0H58L42,49L59,100H36L29,68L22,100H-1L16,49Z"
        fill="var(--brand-x)"
        fillRule="evenodd"
      />
    </svg>
  );
}

/**
 * The store's name as the header shows it: the MERX wordmark while the name in
 * src/config/store.ts is "Merx", or the name as plain text if it is changed to another one.
 */
export function StoreName() {
  return STORE.name === "Merx" ? <MerxWordmark label={STORE.name} /> : <>{STORE.name}</>;
}
