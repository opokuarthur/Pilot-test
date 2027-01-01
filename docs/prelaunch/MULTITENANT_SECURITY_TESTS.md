# 6. Tests that keep shops apart

`config/tests/test_attacks.py` reads the site's own list of addresses. It visits **every** vendor page as the owner of a
different shop and with no login. A new page is attacked too, and the test fails if nobody says which id to attack.

| Attack | Result |
|---|---|
| Open another shop's item, order, customer, area, price request or share page by its id | PASS, 404 |
| Send a form to each of those, with everything needed to act on it | PASS, 404 and every row unchanged |
| Look for the other shop's secret word on every list, search, sales, download and account page | PASS, never shown |
| Add an item or area with the other shop's id in the form | PASS, lands in your own shop |
| Change `store`, `owner` or `id` while saving | PASS, ignored |
| Visit every page with no login | PASS, sent to log in, nothing changed |
| Press buttons from another website | PASS, refused |
| A customer looking for what an item cost | PASS, never shown |
| A vendor deleting a shop or account by another shop's name | PASS, only ever their own |
| Report's contact details reaching the reported shop | PASS, never shown |
| Erasing a customer at one shop | PASS, the same person at another shop is untouched |
| A vendor opening a shop or item that TapnBuy closed | PASS, refused |
| A vendor opening `/admin/`, `/owner/` or the sign-up list | PASS, refused |
| The same in a real browser, two vendors | PASS, 404 on four addresses |

Related tests: `stores/tests/test_isolation.py`, `orders/tests/test_customers.py`, `test_download.py`, `test_sales.py`.

Not covered: PostgreSQL itself doesn't know about shops. Anyone with the database password sees all of them.
