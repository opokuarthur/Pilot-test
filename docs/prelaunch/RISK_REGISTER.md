# 3. Risk register

Updated on 1 January 2027, after the fixes. The first version, written before any change, is in Git at `c2fc41e`.

**FIXED** means fixed in the code and proved by a test. Nothing here has been deployed
yet. Tests named below are in `config/tests/test_prelaunch.py` unless another file is given.

P0 must be solved before any real customer. P1 before a public launch. P2 soon after. P3 when convenient.

| ID | Level | Risk and impact | Evidence | Fix | State | Proof |
|---|---|---|---|---|---|---|
| TNB-01 | P0 | The only online database is on a free plan that Render deletes after about 30 days. It holds every order and photo. Everything could be lost | `render.yaml`, `plan: free` | Paid database with daily backups, plus our own copies. Scripts are written and a restore was rehearsed | **OPEN.** Needs the owner's Render account | Rehearsal VERIFIED. Real database NOT VERIFIED |
| TNB-02 | P1 | One stolen password opened every shop, customer and the sign-up list | `accounts/admin.py` had no second step | A code from a phone app on all owner pages (`accounts/owner.py`, `django-otp`) | FIXED | `OwnerSecondStepTests`, browser |
| TNB-03 | P1 | A dishonest shop couldn't be closed, and customers had nowhere to report one. Blocking its owner left the shop open | Probe: shop page gave 200 with a blocked owner | Close a shop or take down an item in the admin. Report page on every shop | FIXED | `ClosedShopTests`, `ReportTests`, browser |
| TNB-04 | P1 | A vendor could delete their shop but not their login | No such page in the address list | Delete my account | FIXED | `AccountTests`, browser |
| TNB-05 | P1 | No way to change a password while logged in, or to log out a lost phone | No such page | Change my password. It ends every other login | FIXED | `AccountTests` |
| TNB-06 | P1 | Someone holding an unlocked phone could send all payments to their own number, or erase the shop | `stores/views.py` asked for nothing | The password is asked again for both | FIXED | `AccountTests`, `stores/tests/test_delete.py`, browser |
| TNB-07 | P1 | Nobody would know the site was broken | Errors went only to a log | Crashes are emailed without private details. `/healthz/` for an uptime checker | FIXED in code. The outside checker is the owner's step | `HealthTests` |
| TNB-08 | P1 | The privacy page left out storage abroad, how long things are kept, and the vendor's role | `templates/pages/privacy.html` | Facts corrected | FIXED as to facts. Wording: LEGAL REVIEW REQUIRED | Read against the code |
| TNB-09 | P1 | No legal entity, data protection registration or reviewed terms | Nothing on record | Drafts in LEGAL_DRAFTS.md | **OPEN.** Owner, lawyer, regulator | None |
| TNB-10 | P1 | No production or staging environment, and no domain | `render.yaml` describes a test | Steps in PRODUCTION_DEPLOYMENT_RUNBOOK.md | **OPEN.** Needs purchases | None |
| TNB-11 | P2 | A program without cookies added a view every time, so a vendor's figures could be false | Probe: 30 requests, 30 views | At most 30 an hour for one item, app and internet address. Only real page opens count | FIXED. Not perfect: see SECURITY_AUDIT.md | `HonestNumbersTests` |
| TNB-12 | P2 | HSTS lasted an hour. Two protective headers were missing | `check --deploy`, response headers | One year. `Permissions-Policy`, `frame-ancestors` | FIXED | `SafeBrowserTests`, header check |
| TNB-13 | P2 | A reset link worked for 3 days | Django's default | 2 hours, and the email says so | FIXED | `SafeBrowserTests` |
| TNB-14 | P2 | Packages weren't locked, and nothing looked for known problems in them | `requirements.txt`, workflow | `requirements.lock` with fingerprints. `pip-audit` and `ruff` on GitHub, weekly too | FIXED. GitHub's own steps are still pinned by version, not fingerprint | Clean install from the lock |
| TNB-15 | P2 | Old visits piled up between deploys | Probe: one row for each visitor | Cleared once a day through `/healthz/` | FIXED once an uptime checker runs | `HealthTests` |
| TNB-16 | P3 | Signing up, or the time a reset takes, can show that an email has an account | `accounts/forms.py`, `PasswordReset` | Accepted for now. Both are limited by address | ACCEPTED | `accounts/tests` |
| TNB-17 | P2 | An admin could change where a shop's customers send money, with no warning | `stores/admin.py` | Those fields can't be edited in the admin | FIXED | `AdminTests` |
| TNB-18 | P2 | We recommended shops whose owner never confirmed an email | `catalog/storefront.py` | Only confirmed owners appear in Explore shops and Shop all | FIXED | `AdminTests` |
| TNB-19 | P3 | The owner's password stays in Render's settings | `make_owner.py` | The second step limits the harm. Remove both settings once the account works | OPEN, owner | None |
| TNB-20 | P2 | The repository is public, `main` is unprotected, and other branches hold unrelated projects | GitHub's answer: `public`, `protected: false` | Make it private, protect `main`, turn on two-step login | **OPEN.** Owner | None |
| TNB-21 | P3 | A crash or refused form showed a bare page | Only `404.html` existed | `500.html` and `403_csrf.html` | FIXED | `SafeBrowserTests`, `HealthTests` |
| TNB-22 | P2 | Email isn't sent from our own domain, so it may land in spam or be imitated | No domain | SPF, DKIM and DMARC once the domain is bought | **OPEN.** Needs the domain | None |
| TNB-23 | P1 | A customer who asked to be erased couldn't be | The admin was read-only | "Erase who these customers were" in the admin. The sale stays, the person goes | FIXED | `AdminTests` |
| TNB-24 | P2 | The free server sleeps, and the first visit takes about a minute | README, `render.yaml` | Paid plan | **OPEN.** Needs a purchase | None |
| TNB-25 | P2 | No bot check on sign-up | `accounts/views.py` | Limited to 60 an hour for one address. A bot check is planned | OPEN | `accounts/tests/test_limits.py` |

## What was looked for and not found

No way was found for one vendor to read or change another's data. No injection, script injection, forged form, open
redirect or overselling was found either. SECURITY_AUDIT.md says what was tried. This is not a promise that none exists.
