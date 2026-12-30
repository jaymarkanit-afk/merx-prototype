// The demo's made-up data. No real store, person, customer or price list is in here.
// Sales are not listed one by one: demoStore.ts makes 30 days of them, counted back from today.
import type { Role } from "../auth";

export type DemoAccount = { username: string; password: string; name: string; role: Role };

/** The two demo accounts, shown on the Sign in page. They are not secret. */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  { username: "owner", password: "demo123", name: "Demo Owner", role: "owner" },
  { username: "cashier", password: "demo123", name: "Demo Cashier", role: "cashier" },
];

export const DEMO_STORE_CODE = "DEMO2468";
export const DEMO_REGISTERS = ["Register 1", "Register 2"];
export const DAYS_OF_SALES = 30;

/** Each category with its icon (features/inventory/icons.ts). */
export const DEMO_CATEGORIES = [
  { name: "Beverages", icon: "beverages" },
  { name: "Instant Food", icon: "instantFood" },
  { name: "Snacks", icon: "snacks" },
  { name: "Dairy", icon: "dairy" },
  { name: "Rice & Grains", icon: "riceGrains" },
  { name: "Canned Food", icon: "cannedFood" },
  { name: "Sauces & Oils", icon: "sauces" },
  { name: "Household", icon: "detergent" },
];

type DemoProduct = {
  name: string;
  category: string;
  unit?: "piece" | "pack" | "kg";
  price: number;
  cost: number;
  /** What is left today. */
  stock: number;
  restockMin?: number;
  expiresInDays?: number;
};

export const DEMO_PRODUCTS: DemoProduct[] = [
  { name: "Cola 1L", category: "Beverages", price: 48, cost: 40, stock: 36 },
  { name: "Orange Juice 250ml", category: "Beverages", price: 18, cost: 13.5, stock: 42 },
  { name: "Iced Tea 500ml", category: "Beverages", price: 25, cost: 19, stock: 6, restockMin: 10 },
  { name: "Bottled Water 500ml", category: "Beverages", price: 15, cost: 9, stock: 64 },
  { name: "3-in-1 Coffee", category: "Beverages", price: 9, cost: 6.75, stock: 88 },
  { name: "Instant Noodles Chicken", category: "Instant Food", price: 14, cost: 11, stock: 55 },
  { name: "Instant Noodles Beef", category: "Instant Food", price: 14, cost: 11, stock: 38 },
  { name: "Cup Noodles", category: "Instant Food", price: 28, cost: 22, stock: 19, expiresInDays: 20 },
  { name: "Instant Lugaw", category: "Instant Food", price: 22, cost: 16.5, stock: 14 },
  { name: "Potato Chips", category: "Snacks", price: 35, cost: 27, stock: 17 },
  { name: "Cheese Curls", category: "Snacks", price: 10, cost: 7.5, stock: 46 },
  { name: "Salted Peanuts", category: "Snacks", price: 8, cost: 5.5, stock: 0 },
  { name: "Chocolate Bar", category: "Snacks", price: 20, cost: 14, stock: 3, restockMin: 5, expiresInDays: 10 },
  { name: "Butter Biscuits", category: "Snacks", unit: "pack", price: 42, cost: 33, stock: 21 },
  { name: "Banana Chips", category: "Snacks", price: 25, cost: 18, stock: 16 },
  { name: "Fresh Milk 1L", category: "Dairy", price: 95, cost: 80, stock: 12, restockMin: 4, expiresInDays: 25 },
  { name: "Evaporated Milk", category: "Dairy", price: 32, cost: 26, stock: 27 },
  { name: "Cheese Block 165g", category: "Dairy", price: 58, cost: 47, stock: 11, expiresInDays: 60 },
  { name: "Regular Rice", category: "Rice & Grains", unit: "kg", price: 46, cost: 40, stock: 62.5, restockMin: 15 },
  { name: "Premium Rice", category: "Rice & Grains", unit: "kg", price: 58, cost: 50, stock: 38.25, restockMin: 15 },
  { name: "Mung Beans", category: "Rice & Grains", unit: "kg", price: 110, cost: 92, stock: 7.5, restockMin: 3 },
  { name: "Sardines 155g", category: "Canned Food", price: 24, cost: 19, stock: 48 },
  { name: "Corned Beef 150g", category: "Canned Food", price: 42, cost: 34, stock: 23 },
  { name: "Tuna Flakes 155g", category: "Canned Food", price: 38, cost: 31, stock: 26 },
  { name: "Soy Sauce 350ml", category: "Sauces & Oils", price: 21, cost: 16, stock: 18 },
  { name: "Vinegar 350ml", category: "Sauces & Oils", price: 18, cost: 13, stock: 20 },
  { name: "Cooking Oil 250ml", category: "Sauces & Oils", price: 36, cost: 30, stock: 15 },
  { name: "Dish Soap 200ml", category: "Household", price: 45, cost: 34, stock: 13 },
  { name: "Laundry Powder 70g", category: "Household", price: 12, cost: 9, stock: 52 },
  { name: "Shampoo Sachet", category: "Household", price: 7, cost: 5, stock: 74 },
];

/** Made-up suki. Philippine mobile numbers never start with 0900, so nobody has these. */
export const DEMO_SUKI = [
  { name: "Sample Suki Ana", phone: "9000000001", joinedDaysAgo: 210, points: 12, usb: "DEMO0001" },
  { name: "Sample Suki Ben", phone: "9000000002", joinedDaysAgo: 150, points: 8, usb: "DEMO0002" },
  { name: "Sample Suki Carla", phone: "", joinedDaysAgo: 95, points: 5, nfc: "04:DE:00:00:00:01" },
  { name: "Sample Suki Dino", phone: "9000000004", joinedDaysAgo: 60, points: 0 },
  { name: "Sample Suki Ella", phone: "9000000005", joinedDaysAgo: 33, points: 3, usb: "DEMO0005" },
];
