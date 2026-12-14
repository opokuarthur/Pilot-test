# Mamalu POS

A locally-hosted business management app for a wholesale drinks & water
business. Handles inventory, sales, expenses, customers, and reporting for
a shop that sells at both wholesale and retail prices.

Runs entirely on one machine (Node.js + Express + SQLite) with no internet
dependency and no monthly hosting cost.

## Features

- **Accounts & Permissions** — Owner and Employee roles. Everyone logs in
  with a PIN (6–12 digits) or a password (8+ characters), and can change it
  on the My Account page. Employees can add and edit products, prices and stock (shop and
  fridge). Owner-only: deleting products and sales, financial reports,
  the daily summary, and the activity log. Every sale, edit,
  and deletion is logged with who did it and when.
- **Dashboard** — today's sales, goods traded, current stock value,
  monthly profit.
- **Inventory** — add products with cost/selling price and starting
  quantity, track stock levels and history.
- **Sales** — record sales through a cart/checkout flow, view sales
  history, close out the day with an income/expense/profit summary,
  and track credit & partial payments.
- **Expenses** — log purchases and costs by vendor, category, and payment
  method.
- **Documents** — generate receipts and invoices, and download sales and
  financial reports.
- **Customers** — a customer list tied to sales and credit.
- **Fridge** — a separate stock list for the fridge at the front of the shop.
  Move whole or half packs from shop stock into the fridge (the bottles are
  counted and costed per piece), add snacks directly, record quick fridge
  sales, and see shop vs fridge revenue in the daily summary.

- **Login security** — 5 wrong tries locks an account for a minute (longer
  each time after that). Screens lock after 10 minutes without use. Owner
  logins end after 4 hours. The owner gets a recovery code for a forgotten
  password, and wrong tries show on the dashboard.
- **Start fresh** — on My Account, the owner can delete all entered data
  (products, sales, expenses, customers, invoices, fridge, activity log)
  while keeping logins. A full copy is saved first in
  `backups/before-reset/`; to undo, stop the app and put that copy in
  `data/` as `mamalupos.db`.

## Tech stack

- Node.js + Express
- SQLite (single-file database, easy to back up)
- Vanilla HTML/CSS/JS on the frontend

## Getting started

```bash
npm install
npm start
```

The app runs at `http://localhost:3000` by default (set `PORT` to
override). It only listens on this computer (`127.0.0.1`). To open it from
a phone, use `tailscale serve --bg 3000`, or set `HOST=0.0.0.0` to listen on
the local network.

If the owner forgets their password and has lost the recovery code, run
`npm run reset-owner` on the shop computer. It prints a temporary password. The SQLite database and daily backups are written to `data/`
and `backups/`, which are not tracked in git.

## Project structure

```
server/     Express app, routes, and database access
public/     Frontend pages, styles, and client-side JS
```
