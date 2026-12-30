// Finding a product by its name. Since 20261212000001 a product's size is part of its name
// ("Coke 1L"), so a search ignores spaces: "coke 1l" and "coke 1 l" both find Coke 1L.

const compact = (text: string) => text.toLowerCase().replace(/\s+/g, "");

/** True when the name contains the search, with or without spaces. An empty search matches. */
export function matchesSearch(name: string, query: string): boolean {
  const lower = query.trim().toLowerCase();
  if (!lower) return true;
  return name.toLowerCase().includes(lower) || compact(name).includes(compact(lower));
}

/**
 * True when the name starts with the search, for putting the best matches first. An empty search
 * matches everything, as String.startsWith("") does: the pages show every product then.
 */
export function startsWithSearch(name: string, query: string): boolean {
  const lower = query.trim().toLowerCase();
  if (!lower) return true;
  return name.toLowerCase().startsWith(lower) || compact(name).startsWith(compact(lower));
}

const SIZE_SUFFIX = /^\d+(\.\d+)?\s*(g|kg|ml|l)$/i;

/**
 * The name to show for something sold under `soldName`. Sales before 20261212000001 kept the name
 * without its size ("Coke"), while the product is now "Coke 1L". When today's name is the sold
 * name plus a size, today's name is shown, so two sizes stay apart in old sales. Any other
 * rename leaves the name it was sold under.
 */
export function soldName(soldName: string, todayName: string | undefined): string {
  if (!todayName) return soldName;
  const sold = soldName.trim();
  if (!todayName.toLowerCase().startsWith(`${sold.toLowerCase()} `)) return soldName;
  return SIZE_SUFFIX.test(todayName.slice(sold.length).trim()) ? todayName : soldName;
}
