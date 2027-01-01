# 7. Test results

Run on 1 January 2027 with Python 3.13 and PostgreSQL 16, on made-up data. Nothing was run against the online sites.

| Check | Result |
|---|---|
| Automated tests | **462 run, 462 passed** |
| Regression tests for this audit | 29 run, 29 passed |
| First full run after the fixes | 454 passed, **7 failed**. Each failed because it now met the new password or code step. They were updated to supply it. None was removed |
| Migrations match the models | PASS |
| Lint and security rules (`ruff`) | PASS. Long lines aren't counted |
| Security scan (`bandit`) | 1 medium: `urlopen` in `config/email.py`. Checked: it only ever calls Brevo's fixed address |
| Known problems in packages (`pip-audit`) | 1, not reachable. See SECURITY_AUDIT.md |
| Clean install from `requirements.lock` | PASS |
| Django's deploy check | 2 warnings, about HSTS for subdomains and preload. Left until the domain is chosen |
| Static files for the live site | PASS |
| Type check | NOT RUN. The project has no type annotations |
| Secrets in all Git history | None found |

## Journeys in a real browser

Chromium, phone size, the two sites with live settings on a local copy. Pages also measured at 320, 390 and 1280 wide.

| # | Journey | Result |
|---|---|---|
| 1, 4 | Register and create a shop | PASS |
| 2 | Confirm the email | PASS |
| 3 | Log out, wrong password, log in | PASS |
| 5, 6, 7, 8 | Add an item with a photo, publish, edit | PASS |
| 9, 10 | A guest opens the shop and a tracked link | PASS |
| 11 | Order without an account | PASS |
| 12, 13 | The vendor moves it to completed, and the customer sees it | PASS |
| 14, 15 | Sales and profit are right, and Instagram gets the credit | PASS |
| 16 | Change the Mobile Money number: password asked, owner emailed | PASS |
| 17 | A second vendor tries the first one's pages | PASS, 404 |
| 18 | Delete the account | PASS |
| 19 | Recover a password. Old login ends, link works once | PASS |
| | Report a shop, the owner's code, close a shop | PASS |
| | Billing | Not applicable. There is none |

## Speed, on this computer

| Page, with 1,000 items and 5,000 orders | Time |
|---|---|
| Shop page | 0.10 s |
| Item page, Shop all, Orders, Customers | 0.02 to 0.03 s |
| Sales | 0.39 s |
| Download of every order | 0.44 s |

300 shop visits, 20 at once, on one worker with four threads: 65 a second, 95% within 0.34 seconds, no errors. Render's
smaller machines will be slower. Real speed there: NOT VERIFIED.

## Not verified

Real emails arriving, Render's own behaviour, iPhone Safari, a slow mobile network, and a screen reader.
