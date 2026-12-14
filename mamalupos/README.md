# Mamalu POS

A locally-hosted business management app for a wholesale drinks & water
business. Handles inventory, sales, expenses, customers, and reporting for
a shop that sells at both wholesale and retail prices.

Runs entirely on one machine (Node.js + Express + SQLite) with no internet
dependency and no monthly hosting cost.

## Features

- **Accounts & Permissions** — Owner and Employee roles with short PIN
  login. Employees can add and edit products, prices and stock (shop and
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
override). The SQLite database and daily backups are written to `data/`
and `backups/`, which are not tracked in git.

## Project structure

```
server/     Express app, routes, and database access
public/     Frontend pages, styles, and client-side JS
```
