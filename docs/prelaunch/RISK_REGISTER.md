# 3. Risk register

First version, written before any fix. Status: OPEN for every line.

| ID | Severity | Risk |
|---|---|---|
| TNB-01 | P0 | The only online database is on a plan that is deleted after about 30 days. It holds the photos too. No backup, no tested restore |
| TNB-02 | P1 | The owner's admin login has no second step |
| TNB-03 | P1 | No way to close a dishonest shop or take down an item, and nowhere for a customer to report one |
| TNB-04 | P1 | A vendor can delete their shop but not their account |
| TNB-05 | P1 | No page to change a password while logged in |
| TNB-06 | P1 | The Mobile Money number can be changed, and the shop erased, without typing the password again |
| TNB-07 | P1 | Nobody is told when the site breaks. No health check |
| TNB-08 | P1 | The privacy page leaves out hosting abroad, how long things are kept, and who is responsible |
| TNB-09 | P1 | No legal entity, data protection registration or reviewed terms on record |
| TNB-10 | P1 | No production or staging environment, and no domain |
| TNB-11 | P2 | Item views can be inflated by a program that keeps no cookies |
| TNB-12 | P2 | HSTS lasts one hour. No Permissions-Policy or frame-ancestors |
| TNB-13 | P2 | A password reset link works for 3 days |
| TNB-14 | P2 | Packages aren't locked by hash, and nothing checks them for known problems |
| TNB-15 | P2 | Old sessions and counters are cleared only at a deploy |
| TNB-16 | P3 | Sign-up and reset timing can show that an email has an account |
| TNB-17 | P2 | An admin can silently change where a shop's customers send money |
| TNB-18 | P2 | A shop whose owner never confirmed an email can appear in Explore shops |
| TNB-19 | P3 | The owner's password stays in Render's settings and is set again at each deploy |
| TNB-20 | P2 | The repository is public, `main` has no protection, and it holds unrelated projects |
| TNB-21 | P3 | No page of our own for a crash or a refused form |
| TNB-22 | P2 | Sender address isn't on our own domain, so SPF, DKIM and DMARC can't be set |
| TNB-23 | P1 | A customer's details can't be erased on request: the admin is read-only and there's no tool |
| TNB-24 | P2 | One small server: about a minute to wake up, four requests at a time |
