# Merx POS Prototype

A demo of the Merx point of sale: Checkout, Inventory, Reports, Suki Rewards, Settings and Staff.

**Sample data only.** The products, sales, suki customers and staff are made up. There is no server, no database and no internet connection. What you change stays in your own browser, and **Account > Reset demo** brings the first sample data back.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm start
```

`npm start` builds the demo and opens it at http://localhost:4180. Press Ctrl + C to stop it.

## Demo accounts

| Username | Password | Can open |
|---|---|---|
| owner | demo123 | Every page |
| cashier | demo123 | Checkout, My sales and Suki Rewards |

## Where things are

- `src/features`: the screens
- `src/repositories/demo`: the sample data (`demoData.ts`) and the selling, stock and points rules (`demoStore.ts`)
- `css`, `Icons`, `js`: the shared styles, icons and card reader scripts
