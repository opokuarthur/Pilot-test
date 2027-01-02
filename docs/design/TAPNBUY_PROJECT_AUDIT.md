# Project audit

What TapnBuy is today, what gets in its way, and what must survive the redesign. Checked in January 2027 on a private copy with made-up data. No application code was changed.

## How it is built

One Django 5.2 website with PostgreSQL. Pages are Django templates with plain CSS and a little plain JavaScript. There is no React and no build step. It runs on Render from GitHub.

| Part | What it does |
| --- | --- |
| `accounts` | Sign-up, sign-in, email confirmation, account deletion |
| `stores` | A seller's shop, its look, delivery areas, the dashboard home, sales |
| `catalog` | Items, sizes, stock, share links and which app a visitor came from |
| `orders` | Basket, orders, returns, sales added by hand, customers |
| `offers` | "Ask for a better price" |
| `shoppers` | Customers' optional sign-in |
| `early` | The sign-up list |
| `config` | Settings, security rules, the front page |

Styles live in `static/css/site.css` (702 lines) and `static/css/themes.css` (343 lines). There are about 95 addresses and 467 automated tests.

## What works and must stay

- Each seller sees only their own shop, orders, customers and costs. Tests check this.
- Security rules for scripts. The redesign has to work without inline scripts.
- Customers order without an account and pay the seller directly.
- Profit for each order, stock for each size, returns and price requests.
- A link for each app, so a seller sees which app brought an order.
- Three shop looks (Osu, Adum, Labone), 4:5 photos, plain wording.
- It is light: the front page is about 690 KB and the dashboard about 310 KB.

## What I measured

23 screens at 1440, 1024 and 390 pixels wide. All opened, none scrolled sideways, none had script errors, and no photo lacked a description.

| Screen, on a phone | Height |
| --- | --- |
| Front page | 6,830 px |
| Shop | 4,461 px |
| Orders | 3,659 px |
| Dashboard | 3,198 px |

## What gets in the way

**Website**
- Two headlines compete on the first screen, so there is no single promise.
- It never shows the dashboard, which is the reason to join.
- The same semi-bold type is used for everything.

**Dashboard**
- Content stops at about 985 px, so a third of a laptop screen is empty.
- Where sales came from, the main reason to use TapnBuy, is not on Home.
- Everything is a white box on cream, so nothing looks more important.
- Items has no search, filter or table, and no Post button.
- Customers and unpaid orders are links hidden inside Orders.
- On a phone, six menu entries sit at the top, far from the thumb.

**Shop**
- The cover is a collage of two crops, which weakens both photos.
- An item has one photo.
- Three equally strong buttons compete on the item page.
- The phone page uses 12 to 14 text sizes.

## Technical risks

| Risk | How to handle it |
| --- | --- |
| Styles are shared, so one change can move many pages | Add the new tokens first, then change one page at a time |
| Tests look for certain words on pages | Run all tests after each page, and update a test only when the wording changed on purpose |
| Several photos for each item needs a new table | An addition, nothing removed. Needs the owner's yes and a backup first |
| Large photos on paid data | Two sizes of each photo, and nothing below the first screen loads early |
| Sellers' own photos will be uneven | Fixed 4:5 frame, neutral ground, and one page of photo tips |
