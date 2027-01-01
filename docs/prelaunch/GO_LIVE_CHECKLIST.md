# 12. Go-live checklist

1 January 2027. **Decision: NOT READY** for a public launch. VERIFIED rows were tested on a local copy, not online.

## Technical

| Check | Status | Evidence | Remaining action |
|---|---|---|---|
| Authentication security | VERIFIED | SECURITY_AUDIT.md | None |
| Authorization | VERIFIED | Permission table and tests | None |
| Cross-tenant isolation | VERIFIED | MULTITENANT_SECURITY_TESTS.md | None |
| Database security | PARTIALLY VERIFIED | Closed to outside connections in `render.yaml` | Check it in Render |
| Secrets management | PARTIALLY VERIFIED | Git history clean | Check Render. New keys for production |
| API security | VERIFIED | SECURITY_AUDIT.md | None |
| File upload security | VERIFIED | `catalog/tests` | Watch the Pillow fix |
| Order integrity | VERIFIED | Many buyers at once, tests | None |
| Analytics integrity | PARTIALLY VERIFIED | `HonestNumbersTests` | Views are estimates by nature |
| Privacy controls | VERIFIED | Delete and erase tests | Agree how long to keep things |
| Backups | **FAILED** | Free database, no known copy | Paid database, first copy |
| Tested restoration | PARTIALLY VERIFIED | Local rehearsal passed | Repeat with a real copy |
| Monitoring | NOT VERIFIED | `/healthz/` exists | Add an uptime checker |
| Error reporting | PARTIALLY VERIFIED | `HealthTests` | Set `ALERT_EMAIL`, deploy |
| Email delivery | NOT VERIFIED | Works locally | Own domain, SPF, DKIM, DMARC, send a real one |
| Performance | PARTIALLY VERIFIED | 65 shop visits a second locally | Paid plan, test there |
| Mobile responsiveness | VERIFIED | 320, 390 and 1280 wide, Chromium | Try a real iPhone |
| Automated tests | VERIFIED | TEST_RESULTS.md | None |
| Production configuration | **BLOCKED** | No production or domain | PRODUCTION_DEPLOYMENT_RUNBOOK.md |
| Incident response | PARTIALLY VERIFIED | Runbook | Fill in names. Practise once |
| Vendor support | PARTIALLY VERIFIED | Contact page, report page | Fill in the contact settings |
| Deployment rollback | NOT VERIFIED | Written steps | Practise on the test site |
| Independent penetration test | NOT VERIFIED | Not done | Before growing |

## The owner

| Check | Status | Evidence | Remaining action |
|---|---|---|---|
| Two-step login on GitHub, Render, Brevo, email, registrar | NOT VERIFIED | Can't be seen | Turn on each |
| Repository private, `main` protected | **FAILED** | Public and unprotected | Change both in GitHub |
| Domain | **BLOCKED** | None | Buy it |
| Test shops using real names removed | NOT VERIFIED | Online database not seen | Look and delete |
| Payment arrangement | VERIFIED | Buyers pay vendors directly | Ask a lawyer before changing this |
| How vendors are checked | NOT VERIFIED | No check exists | Decide |

## Lawyer

| Check | Status | Evidence | Remaining action |
|---|---|---|---|
| Legal documentation | LEGAL REVIEW REQUIRED | Drafts only | Review and approve |
| What sellers must show buyers (Act 772, section 47) | LEGAL REVIEW REQUIRED | Not shown today | Confirm, then we build it |
| Controller and processor roles, storage abroad | LEGAL REVIEW REQUIRED | DATA_FLOW_AND_PRIVACY.md | Confirm |

## Accountant and regulators

| Check | Status | Evidence | Remaining action |
|---|---|---|---|
| Business registration (ORC) | NOT VERIFIED | None seen | Register |
| Tax registration (GRA), VAT | NOT VERIFIED | None seen | Ask an accountant |
| Data Protection Commission | NOT VERIFIED | None seen | Register before launch |

## What would change the decision

**A controlled beta**, with a few sellers who know it's a test: deploy these fixes, paid database with a tested copy, contact and
alert settings, uptime checker, two-step logins, and the lawyer's answer on data protection registration.

**A public launch**: all of that, plus the domain and email records, a separate production, registrations, and approved documents.
