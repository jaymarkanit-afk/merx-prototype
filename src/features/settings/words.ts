export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** "1 category", "6 categories", as the old Settings page. */
export const categoryCount = (count: number) => `${count} categor${count === 1 ? "y" : "ies"}`;
