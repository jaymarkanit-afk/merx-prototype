// The limit on how many products a store can have (decided 2026-12-26). These are the words and the
// numbers the screens show. Only products on sale count, each once, whatever its stock.

/** A store's real numbers. */
export type ProductLimit = { products: number; limit: number };

export const EACH_COUNTS_ONCE =
  "Each product counts once, no matter how many pieces you have in stock.";

const count = (value: number) => value.toLocaleString("en-US");
const products = (value: number) => `${count(value)} ${value === 1 ? "product" : "products"}`;

export const atProductLimit = (limit: ProductLimit | undefined) =>
  limit !== undefined && limit.products >= limit.limit;

/** Inventory's line: a warning from 90% of the limit. */
export function productLimitLine({ products: now, limit }: ProductLimit) {
  const line = `${count(now)} of ${count(limit)} products`;
  // In whole numbers: 0.9 * limit is not always exact.
  if (now * 10 < limit * 9) return { text: line, warning: false };
  const left = limit - now;
  return { text: left > 0 ? `${line}. Only ${count(left)} left to add.` : line, warning: true };
}

const REACHED = "You have reached the limit of";

/** At the limit, wherever a product would be added, restored or imported. */
export function limitReachedText(limit: number) {
  return `${REACHED} ${products(limit)}. Archive products you no longer sell.`;
}

/** Whether a message is limitReachedText's. */
export const isLimitReachedText = (message: string) => message.startsWith(REACHED);

/** An import that would go over the limit. Nothing of it comes in. */
export function importOverLimitText({
  limit,
  inFile,
  added,
  left,
}: {
  limit: number;
  inFile: number;
  /** How many of the file's products are not in the store yet. */
  added: number;
  left: number;
}) {
  const some = added < inFile ? `, ${count(added)} of them new` : "";
  return `${limitReachedText(limit)} This file has ${products(inFile)}${some}, and you can add ${count(left)} more. Nothing was imported.`;
}
