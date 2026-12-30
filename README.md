# Merx POS Prototype

Merx is a point of sale (POS) for a small store: it sells products, counts stock, shows reports and gives points to regular customers ("suki"). This prototype lets you try the screens on your own computer.

**This is a demo with sample data only. Not for real use.**

![The Checkout page with sample products](docs/checkout.png)

## What you need

- **Node.js 22.22.0 or newer.** Get the LTS version from [nodejs.org](https://nodejs.org) and install it. npm comes with it.
- **A web browser**, such as Chrome or Edge.
- **Git** is optional.

To check your Node.js version, open a terminal and type:

```
node -v
```

## How to run it

### Step 1: Get the files

Choose **one** option.

**Option A: without Git**

1. On this GitHub page, tap **Code**, then **Download ZIP**.
2. Extract the ZIP file.
3. Open the extracted folder until you see the file `package.json`.
4. Open a terminal in that folder. On Windows, click the folder's address bar, type `cmd` and press Enter.

**Option B: with Git**

```
git clone https://github.com/jaymarkanit-afk/merx-prototype.git
cd merx-prototype
```

### Step 2: Install

You need internet for this step. Do it only the first time.

```
npm install
```

### Step 3: Start

```
npm start
```

Your browser opens http://localhost:4180. If it does not, type that address yourself.

Keep the terminal open while you use the demo. To stop it, press **Ctrl + C** in the terminal.

**Next time**, open a terminal in the same folder and run only `npm start`.

## Demo accounts

| Username | Password | Can open |
|---|---|---|
| `owner` | `demo123` | Checkout, Inventory, Reports, Suki Rewards, Settings and Staff |
| `cashier` | `demo123` | Checkout, My Sales and Suki Rewards |

## Things to try

Sign in as `owner` to try all of these.

**Make a sale**

1. In **Checkout**, tap a category, such as **Beverages**, to open it.
2. Tap a product to add it to the cart.
3. Scroll down to the cart. Under **Customer gives**, type the cash amount.
4. Tap **Sell**, then **Complete sale**.

**Sell by weight**

1. In **Checkout**, open **Rice & Grains** and tap **Regular Rice**.
2. Tap **0.5 kg**, or type a weight.
3. Tap **Add to cart**, then finish the sale.

**Add a product**

1. Open **Inventory** and tap **Create product**.
2. Fill in the name, category, prices, unit and starting stock.
3. Tap **Add product**. You can now sell it in Checkout.

**See Reports**

1. Open **Reports**. Your sales are already counted.
2. Change **Period** to see other days.

**Use Suki points**

1. In **Checkout**, add a product to the cart.
2. Scroll down to the cart. Under **Suki Rewards**, choose **Sample Suki Ana** from the list.
3. In **Reward amount to use**, type `5`. The customer pays ₱5 less.
4. Type the cash amount and finish the sale.

## Good to know

- Your changes stay only in your browser. Nobody else sees them.
- To bring the sample data back, open **Account** in the menu and tap **Reset demo**. This removes your changes.
- There is no online server, database or API. `npm start` only shows the pages on your own computer.

## If something goes wrong

| Problem | Fix |
|---|---|
| `npm is not recognized` | Install Node.js from [nodejs.org](https://nodejs.org), then close the terminal and open a new one. |
| `Port 4180 is already in use` | The demo is probably still running in another terminal. Press Ctrl + C there, then run `npm start` again. |
| `package.json` not found (`ENOENT`) | You are in the wrong folder. Open the terminal in the folder that has `package.json`. |

## Folders

| Folder | What is inside |
|---|---|
| `src/features` | The screens, such as Checkout and Inventory |
| `src/app` | The menu, sign-in check and other shared parts |
| `src/domain` | The rules for money, units, points and reports |
| `src/repositories/demo` | The sample data and how the demo saves changes |
| `css`, `Icons`, `public` | The styles, icons and logo |
| `js` | Card reader scripts and the Excel and PDF tools |
| `docs` | The picture in this README |
