// The old app's category icons, from the Icons folder.
const files = import.meta.glob("../../../Icons/*.png", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;
const url = (file: string) => files[`../../../Icons/${file}`] ?? "";

export const CATEGORY_ICONS: Record<string, { url: string; label: string }> = {
  amenities: { url: url("amenities.png"), label: "Amenities" },
  beverages: { url: url("beverages.png"), label: "Beverages" },
  bread: { url: url("bread.png"), label: "Bread" },
  cannedFood: { url: url("canned-food.png"), label: "Canned Food" },
  cigarette: { url: url("cigarette.png"), label: "Cigarettes" },
  dairy: { url: url("dairy.png"), label: "Dairy" },
  detergent: { url: url("detergent.png"), label: "Household & Cleaning" },
  frozenGoods: { url: url("frozengoods.png"), label: "Frozen Goods" },
  instantFood: { url: url("instant-food.png"), label: "Instant Food" },
  riceGrains: { url: url("rice&grains.png"), label: "Rice & Grains" },
  sauces: { url: url("sauces.png"), label: "Sauces & Oils" },
  schoolSupplies: { url: url("school_supplies.png"), label: "School Supplies" },
  snacks: { url: url("snacks.png"), label: "Snacks" },
  sweets: { url: url("sweets.png"), label: "Sweets" },
};

export const iconUrl = (iconId: string | undefined) =>
  CATEGORY_ICONS[iconId ?? ""]?.url ?? CATEGORY_ICONS.bread?.url ?? "";

/** The old categoryAccent: a color per known category, blue for the rest. */
export function categoryAccent(category: string): string {
  return (
    (
      {
        Beverages: "var(--category-blue)",
        "Instant Food": "var(--category-red)",
        Snacks: "var(--category-gold)",
        Dairy: "var(--category-green)",
      } as Record<string, string>
    )[category] ?? "var(--category-blue)"
  );
}
