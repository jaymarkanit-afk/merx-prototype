// Every icon of the app's menu and of the Settings list, drawn in one style, so they never look
// different: lines 2 px wide with round ends on a 24 px square, in the colour of the words beside
// them. Screen readers skip them and read only the name.

// eslint-disable-next-line react-refresh/only-export-components -- the drawings belong with their component, in one file
export const ICONS = {
  // The menu
  checkout:
    "M2 3h3.2l2.5 12.3a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7H6M10.7 20.5a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0zM18.7 20.5a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0z",
  inventory: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  reports: "M3 21h18M6.5 16.5v-5M12 16.5V4M17.5 16.5V8",
  sales: "M5 3v18l2.33-1.6L9.67 21L12 19.4L14.33 21l2.34-1.6L19 21V3zM9 8h6M9 12.5h6",
  suki: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z",
  settings:
    "M10.14 4.53L10.56 1.9L13.44 1.9L13.86 4.53L15.97 5.4L18.12 3.84L20.16 5.88L18.6 8.03L19.47 10.14L22.1 10.56L22.1 13.44L19.47 13.86L18.6 15.97L20.16 18.12L18.12 20.16L15.97 18.6L13.86 19.47L13.44 22.1L10.56 22.1L10.14 19.47L8.03 18.6L5.88 20.16L3.84 18.12L5.4 15.97L4.53 13.86L1.9 13.44L1.9 10.56L4.53 10.14L5.4 8.03L3.84 5.88L5.88 3.84L8.03 5.4zM15.2 12a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 1 1 6.4 0z",
  staff:
    "M12.5 7.5a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M15.5 4.2a3.5 3.5 0 0 1 0 6.6M18 14.4c2.2.8 3.5 2.9 3.5 5.6",
  // Drawn for this menu, as the old flag: a pole with a pennant.
  account: "M16 7.5a4 4 0 1 1-8 0a4 4 0 1 1 8 0zM4.5 21c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5",
  logout: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9.5",
  menu: "M3 6h18M3 12h18M3 18h18",
  feedback: "M3 5h18v14H3zM3.5 6.5L12 13l8.5-6.5",
  arrowDown: "M6 9l6 6 6-6",
  search: "M17.5 10.5a7 7 0 1 1-14 0a7 7 0 1 1 14 0zM16 16l5 5",
  // The camera scanner
  scan: "M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M8 8.5v7M12 8.5v7M16 8.5v7",
  noCamera:
    "M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M8 8l8 8M16 8l-8 8",
  light: "M13 2.5L5 13.5h6L10.5 21.5L19 10.5h-6z",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  // The Settings list (Inventory and Suki Rewards are the menu's)
  store: "M3 9.5 5 4h14l2 5.5M4 9.5V20h16V9.5M3 9.5h18M9.5 20v-5.5h5V20",
  categories: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  data: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14",
  archive: "M3.5 4.5h17V9h-17zM5 9v10.5h14V9M10 13h4",
  appearance: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
} as const;

export type IconName = keyof typeof ICONS;

const LINE = {
  "aria-hidden": true,
  focusable: false,
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** One of the icons above, `size` px square. */
export function Icon({
  name,
  size,
  className,
  strokeWidth = 2,
}: {
  name: IconName;
  size: number;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      {...LINE}
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      strokeWidth={strokeWidth}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** An arrow pointing right, at the end of each Settings row; pointing left, it is "< Settings". */
export function Chevron({ back = false, className }: { back?: boolean; className: string }) {
  return (
    <svg {...LINE} className={className} viewBox="0 0 9 15" width="9" height="15" strokeWidth="2">
      <path d={back ? "M7.5 1.5l-6 6 6 6" : "M1.5 1.5l6 6-6 6"} />
    </svg>
  );
}
