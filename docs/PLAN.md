# TapnBuy plan

## The idea

Vendors keep selling where they sell now. The platform gives each photo a link, and collects the orders, stock and profit behind it.

1. The vendor posts a photo with a selling price and a cost price, and gets a link.
2. They share the link on Instagram, Snapchat, WhatsApp or TikTok.
3. The customer opens it and orders, or asks for a better price. No login.
4. The vendor accepts, suggests another price, or declines.
5. An agreed price works once, for that customer only, and lasts 24 hours.

**The pilot succeeds when** 5 vendors each handle 10 real orders, and at least 3 agree to pay.

## First version

**In:** vendor accounts, posting items, a link per app, item page, checkout, price requests, order tracking, order management, orders added by hand, customers, reports, CSV export, a simple shop page.

**Later:** Mobile Money inside the app, subscriptions, WhatsApp automation, Google Sheets sync, staff accounts.

## How it is built

One Django project, one PostgreSQL database, HTML templates. Every record belongs to a store, directly or through its parent.

**The most important rule:** vendor pages always start from the logged-in vendor's store, never from an ID in the URL alone. `stores/access.py` does this: put `@vendor_page` on every dashboard view and read data through `request.store`. Every vendor page gets a test in `test_isolation.py` where another vendor tries to open it and gets a 404.

**One website:** sellers log in, and their customers open the links they share, all at one address. Browsing every shop (Explore shops and Shop all) is closed while we focus on sellers. `EXPLORE=True` opens it again. The code can still run as two websites (`config/sites.py`), and any page not on the customer list there counts as private.

## Models

| Model | Belongs to | Main fields |
|---|---|---|
| User | | email, when it was confirmed, phone, password |
| Store | User | name, slug, theme, cover photo and words, WhatsApp number, MoMo details, returns text |
| DeliveryZone | Store | name, fee |
| Item | Store | photo, name, slug, description, price, old price, cost, can bargain, is published |
| ItemSize | Item | size, stock. An item without sizes gets one called "One size" |
| LinkTap | Item | app, day, count |
| Customer | Store | name, phone (unique in the store) |
| PriceRequest | ItemSize | private token, name, phone, asked price, vendor's price, note, app, status, end time, order |
| Order | Store, Customer | number, private token, app, status, payment status, delivery details, fee, total |
| OrderPayment | Order | amount, Mobile Money or cash, the day it was paid. An order can be paid bit by bit |
| OrderItem | Order, ItemSize | copied name, size, listed price, price paid, cost, quantity, how many came back |
| Return | OrderItem | quantity, reason, can it be sold again, date |

- **Deleting an item never changes past sales.** Items with orders or price requests are only hidden (`deleted_at`);
  the rest are erased with their photo. See `catalog/services.py`.
- **One basket for each shop,** because each vendor delivers and gets paid separately. It lives in the customer's browser
  and keeps no prices, so the order always uses today's. Everything in it is ordered together, or nothing is.
- **Customers still don't need an account.** Their browser remembers their orders, and "My orders" lists them across all
  shops. Forcing an account loses sales.
- **Customers can have an account if they want one** (`shoppers`). They sign in with a code sent by email, because a
  code by SMS costs money each time. It keeps their orders, price requests and baskets on any phone. It's a separate
  table from vendors' logins, so it can never open a dashboard, and vendors can't see it.
- **Reviews come only from real orders,** one each, after completion. Orders added by hand don't count, and a vendor can't
  hide a bad review. Only we can, in the admin.
- **Shop all shows only shops that chose to be listed.** The rest stay private to people with their link.
- **Customers follows the same rules as Sales,** so the two always agree. Someone shows up once the vendor confirms an
  order, so fake orders never fill the list. A phone number is what makes two orders the same person.
- **The orders download is CSV,** which every spreadsheet opens and needs no extra package. Text that looks like a formula
  is made harmless, because customers type their own names and addresses.
- **Alert emails leave out the customer's details,** because emails get forwarded and shown on lock screens.
  They go only to an address the vendor has confirmed by opening a link. A password reset proves it too.
  They are sent after the order is saved, so an email problem never costs a vendor an order.
- **Orders added by hand are always marked.** They count in every total, but we only have the seller's word for them, so
  Sales says how much they make up. Sellers can delete these, and never an order a customer placed.
- **Returns correct the original sale.** They come off the day it was sold. Damaged returns also cost the seller what they
  paid for the item. TapnBuy records refunds but never moves money.
- **Orders copy names and prices,** so editing an item never changes old sales.
- **One photo is one item.** A black shirt and a white shirt are two items. More photos per item can come later if vendors ask.
- **Uploaded photos are made again as small JPEGs,** which also removes the location that phones save inside them.
- **Themes change only how a shop looks.** All shops share the same pages, so changing theme can't lose an item or an
  order. The three sample shops on Explore are written in code (`catalog/samples.py`), not saved as real shops.
- **Explore shops lists a shop only if its vendor turns that on.** Everyone else is opened by link or exact name.
- **Private tokens are long and random,** so nobody can guess another customer's link.
- **Stock goes down inside a database transaction,** so the last item can't be sold twice.
- **One vendor has one store,** and its address never changes, so shared links keep working.
- **Browsers run only our own scripts** (`config/guard.py`), as a second lock behind escaping what people type.
- **A changed Mobile Money number is always emailed to the owner,** because whoever changes it gets the customers' money.
- **The Sales page compares only like with like.** The time before is the same number of days, up to the same time of
  day, and a shop that's too young for that isn't compared. Tips and percentages need enough orders behind them
  (`orders/advice.py`, `orders/reports.py`), so a new vendor never gets a guess that looks like a fact.
- **Customers message a shop on any app it uses.** Instagram and Facebook have links that open a chat. Snapchat, TikTok
  and X don't, so those open the vendor's profile. A shop needs at least one way to be reached, and it needn't be WhatsApp.
- **A shop's front page fills itself in** (`catalog/shopfront.py`): tiles, new items, the sale and best sellers. Shops with
  fewer than 8 items don't get these rows. "Best sellers" counts only orders made on the site in the last 90 days.
- **New stock is added, never typed over** (`add_stock` in `catalog/services.py`). If the new ones cost more or less, the
  item's cost becomes the average of what is in stock. Past orders keep the cost they were sold at.
- **`config/tests/test_attacks.py` tries every vendor page from another shop's account.** A new page is included by itself.
- **Sellers join a list before we open** (`early/`, at `/join/`). An entry isn't an account. The owner reads and downloads
  the list at `/join/list/`, with the account that `make_owner` creates from OWNER_EMAIL and OWNER_PASSWORD in Render.
- **Limits live in the database** (`accounts/limits.py`), so they need no extra service and survive a restart. Those
  by internet address are generous, because many phones on one mobile network can share an address.
- **Money uses decimals,** because floats make rounding mistakes.

## Phases

| Phase | We build | Done when |
|---|---|---|
| **0. Foundation** | Project, PostgreSQL, user model, tests | It runs on your computer and the tests pass |
| **1. Vendors and stores** | Sign up, login, store details | Two vendors have fully separate dashboards |
| **2. Items and links** | Post a photo, sizes, stock, share links, item page, shop page, link previews, home screen icon | A vendor gets a working link from their phone |
| **3. Ordering** | Checkout, order tracking, and a basic orders page for the vendor | The last item can't be sold twice |
| **4. Bargaining** | Price requests and private prices | An agreed price works once, for one customer |
| **5. Running the shop** | Order search and filters, orders added by hand, customers, reports, CSV | A vendor runs a full day of orders |
| **6. Launch** | Security review, limits on login attempts and fake orders, real emails, new-order alerts, photo storage, backups, hosting | The site is live and a backup has been restored |
| **7. Pilot** | Fixes from 5 real vendors | The pilot goal above is met |

## Still to decide

- Before launch, check that the name TapnBuy is free: business register, web address and trade marks.
