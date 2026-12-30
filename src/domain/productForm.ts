// The rules of Inventory's Add Product, Edit Product and Create Category forms (decided
// 2026-12-04). A form that passes these saves, and one that does not keeps its Save
// button off.
// Plain functions only: each returns a message per field that is wrong, and {} when all is well.
import { sameBarcode } from "./barcodes";
import { UNIT_RULES } from "./units";

export const REQUIRED = "Required";

export type ProductFields = {
  name: string;
  category: string;
  barcode: string;
  price: string;
  cost: string;
  unit: string;
  stock: string;
};
export type ProductField = keyof ProductFields;

type Other = { id: string; name: string; barcode: string };

export const BARCODE_HINT = "Add a barcode if the product has one.";

const decimalsOf = (text: string) => (text.split(".")[1] ?? "").length;
const isNumber = (text: string) => /^\d+(\.\d+)?$/.test(text);

/** A peso amount above 0, to the centavo. */
function pesoError(text: string, what: string): string | null {
  if (!text) return REQUIRED;
  if (!isNumber(text) || Number(text) > 1_000_000) return `Type the ${what} as a number.`;
  if (Number(text) <= 0) return `The ${what} must be more than ₱0.`;
  if (decimalsOf(text) > 2) return `The ${what} can have at most 2 decimals (centavos).`;
  return null;
}

/**
 * What is wrong with each field of the product form. `isNew` adds the starting stock; `others`
 * are the other products on sale, for the name and barcode, which must each be unique.
 */
export function productErrors(
  fields: ProductFields,
  { isNew, others }: { isNew: boolean; others: Other[] },
): Partial<Record<ProductField, string>> {
  const errors: Partial<Record<ProductField, string>> = {};
  const value = (field: ProductField) => fields[field].trim();

  const name = value("name");
  if (!name) errors.name = REQUIRED;
  else if (name.length > 80) errors.name = "A name is at most 80 characters.";
  else if (others.some((other) => other.name.trim().toLowerCase() === name.toLowerCase()))
    errors.name = "Another product already has this name.";

  if (!value("category")) errors.category = REQUIRED;

  // Optional (20261213000001): blank is fine; one that is filled in belongs to one product.
  const barcode = value("barcode");
  // The 12- and 13-digit forms of one barcode count as the same barcode (2026-12-25).
  const holder = barcode ? others.find((other) => sameBarcode(other.barcode, barcode)) : undefined;
  if (barcode && !/^[!-~]{1,64}$/.test(barcode))
    errors.barcode = "A barcode is letters and numbers, with no spaces.";
  else if (holder) errors.barcode = `This barcode is already used by ${holder.name}.`;

  const price = pesoError(value("price"), "sell price");
  if (price) errors.price = price;
  const cost = pesoError(value("cost"), "cost");
  if (cost) errors.cost = cost;

  const unit = value("unit");
  if (!unit) errors.unit = REQUIRED;

  if (isNew) {
    const stock = value("stock");
    const rule = UNIT_RULES[unit as keyof typeof UNIT_RULES];
    if (!stock) errors.stock = REQUIRED;
    else if (!isNumber(stock) || Number(stock) > 1_000_000)
      errors.stock = "Type the starting stock as a number, 0 or more.";
    else if (rule && decimalsOf(stock) > rule.decimals)
      errors.stock =
        rule.decimals === 0
          ? `Starting stock in ${rule.shortLabel} is a whole number.`
          : `Starting stock in ${rule.shortLabel} has at most ${rule.decimals} decimals.`;
  }
  return errors;
}

export type CategoryFields = { name: string; icon: string };

/**
 * What is wrong with each field of Create Category: a name and an icon (a category has no unit
 * since 20261214000001). `names` are the categories already there.
 */
export function categoryErrors(
  fields: CategoryFields,
  names: string[],
): Partial<Record<keyof CategoryFields, string>> {
  const errors: Partial<Record<keyof CategoryFields, string>> = {};
  const name = fields.name.trim();
  // Names that differ only in upper or lower case are the same name.
  const existing = names.find((entry) => entry.toLowerCase() === name.toLowerCase());
  if (!name) errors.name = REQUIRED;
  else if (name.length > 60) errors.name = "A category name is at most 60 characters.";
  else if (existing)
    errors.name = `"${existing}" already exists. Find it in the list, or use another name.`;
  if (!fields.icon) errors.icon = REQUIRED;
  return errors;
}
