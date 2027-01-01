# 2. Security audit

1 January 2027. Measured against OWASP ASVS 5.0 level 2, the OWASP Top 10 (2025) and the OWASP API Security Top 10.
This was a code review with local testing, done with AI help. **It was not an independent penetration test**, and nothing
was attacked online. Ghana's Cybersecurity Act covers who may sell security testing, so hire a provider licensed by the
Cyber Security Authority. LEGAL REVIEW REQUIRED.

Status words: VERIFIED was tested and worked. PARTIALLY VERIFIED and NOT VERIFIED say what's missing.

## Logging in

| Check | Status | Evidence |
|---|---|---|
| Passwords stored as a hash | VERIFIED | Django's PBKDF2, `accounts/tests/test_user.py` |
| Weak passwords refused | VERIFIED | At least 8 characters, not common, not only numbers |
| Reset link: random, once, 2 hours | VERIFIED | `SafeBrowserTests`, browser journey |
| Guessing is slowed | VERIFIED | 10 tries in 15 minutes for one account and place. In the browser test the 11th was refused |
| Reset page doesn't reveal accounts | PARTIALLY VERIFIED | The words are the same. The time taken can differ (TNB-16) |
| A new session at login, none after logout | VERIFIED | Django, browser journey |
| A new password ends other logins | VERIFIED | `AccountTests`, browser journey |
| Cookies are Secure, HttpOnly and SameSite=Lax | VERIFIED | Header check. `csrftoken` isn't HttpOnly, by Django's design |
| Second step for the owner | VERIFIED | `OwnerSecondStepTests`. A code can't be used twice |
| Password asked again for money and deletion | VERIFIED | `AccountTests` |
| Customer codes: 6 digits, 10 minutes, 5 tries, one browser | VERIFIED | `shoppers/tests` |

## Who may do what

| | Guest | Signed-in customer | Vendor | Owner (admin) |
|---|---|---|---|---|
| See a public shop, place an order | Yes | Yes | Yes | Yes |
| See one order | With its private link | Theirs, or with the link | Only their shop's | Yes, can't edit |
| Say they've paid, leave a review | With the link | With the link | No, not on their own shop | No |
| Mark an order paid | No | No | Only their shop's | No |
| Items, areas, costs, sales, customers, download | No | No | Only their shop's | Items and areas |
| Change the Mobile Money number | No | No | Theirs, with the password | No |
| Close a shop, hide a review, erase a customer | No | No | No | Yes |
| Reports and the sign-up list | No | No | No | Yes |

There are no staff or support roles yet. Whoever holds an order's link can open it, like a parcel tracking number. That is
the price of ordering without an account. The code is 128 random bits, pages are never stored or indexed, and the address
isn't passed to other websites.

## Keeping shops apart

VERIFIED by automated attacks on every vendor page. See MULTITENANT_SECURITY_TESTS.md.

**Row-level security.** PostgreSQL could enforce this a second time. It isn't used, and it isn't recommended for launch. The
app uses one database login, so every request would have to set the shop first, and one mistake would hide or break real
orders. The list of pages is tested automatically instead, so a new page can't be forgotten. Look at it again when other
programs or people get direct database access.

## The list of endpoints and common attacks

The full list is `config/urls.py` and each app's `urls.py`. There is no separate API. `/dashboard/new-store/check/` is the
only address that answers in JSON.

| Attack | Status | Evidence |
|---|---|---|
| Another shop's id in an address or form | VERIFIED refused | `test_attacks.py` |
| Extra fields, such as `store`, `owner`, `is_staff`, `closed_at` | VERIFIED ignored | `test_attacks.py`, `test_login.py`, `ClosedShopTests` |
| A changed price, or a price from before | VERIFIED refused | The server works out every total. `test_checkout.py` |
| SQL injection | VERIFIED none found | ORM throughout. The one SQL statement uses parameters. `bandit` agrees |
| Script injection | VERIFIED none found | Escaped on every page tested, and the browser may run only our own files |
| Forged forms (CSRF) | VERIFIED refused | `test_attacks.py`. `/start/` is exempt because it saves nothing |
| Redirects to other sites | VERIFIED refused | `OwnerSecondStepTests`, `shoppers/tests` |
| Server fetching a stranger's address (SSRF) | VERIFIED none | Only Brevo's fixed address is ever called |
| File paths such as `../` | VERIFIED 404 | Local request check |
| Spreadsheet formulas in downloads | VERIFIED made harmless | `test_download.py` |
| Other websites reading our pages (CORS) | VERIFIED refused | No such header is sent |
| Fake `Host` | VERIFIED 400 | Local request check |
| Error pages showing code | VERIFIED none | `DEBUG` off. Own 404, 403 and 500 pages |
| Too many requests | PARTIALLY VERIFIED | Login, reset, sign-up, orders, offers, photos, codes, reports and views are limited. Plain page visits rely on Render and Cloudflare |

## Photos

VERIFIED: up to 15 MB, JPEG, PNG or WebP only, giant pictures refused, always re-made as a new JPEG without location or
comments, under a random name, 200 a day for a shop. SVG is refused. PARTIALLY VERIFIED: Django first opens the file to see
if it's a picture, which uses more of Pillow than our own step does.

## Secrets

Every version of every file, in all 90 commits and all branches, was searched for keys, tokens, passwords in addresses and
private keys. **None were found**, only test values and field labels. No `.env` was ever committed. Nothing needs rotating
because of Git. What is stored in Render, Brevo and the owner's accounts is NOT VERIFIED.

## Headers, as sent by a local copy with live settings

HTTPS redirect, `Strict-Transport-Security: max-age=31536000`, `Content-Security-Policy` with `default-src 'self'`,
`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy`. Private pages are never stored.
Inline styles are allowed, because each shop's colour is written on its page. Subdomains aren't included in HSTS until the
domain is chosen.

## Packages

`pip-audit` found one: **CVE-2026-137940 in Pillow 13.0.0**, with no fix published. It needs Pillow's ImageMath, which we
don't use, and a TIFF picture, which our own step refuses. Not reachable, and ignored by name in the GitHub check. Remove
that line when a fix is out. After locking, nothing else was reported.

## How honest the numbers are

- Views can't be exact. Cleared cookies or a second phone look like a new visitor, and many phones sharing one address can
  reach the limit. Anyone can also edit the app's name in a link. The Sales page should be read as a guide.
- Orders are real rows, never guesses. They count once the vendor confirms. Ones typed in by the vendor say so.
- Views keep no name, address or device. They are a daily total.

## Orders

| Check | Status | Evidence |
|---|---|---|
| The last item can't be sold twice | VERIFIED | 12 buyers at once for 3 items: 3 orders, stock 0 |
| A double tap makes one order | VERIFIED | 8 at once with one key: 1 order |
| Baskets in opposite order don't lock up | VERIFIED | 12 at once: 12 orders |
| A cancelled order can't move on, and stock returns once | VERIFIED | Probe, `test_vendor_orders.py` |
| Old orders keep their price and cost | VERIFIED | `orders/tests` |
| A new order is emailed once | VERIFIED | Browser journey |

Marking a cancelled order as paid is allowed on purpose: the money may arrive late, and the page then says what to refund.

## Not done

- An independent penetration test.
- Any check of the real Render, Brevo or GitHub account settings.
- A look at what is in the online database.
