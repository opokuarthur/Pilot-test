# 10. Going live

Nothing in this audit was deployed. The owner does these steps.

## Now, for the test sites

1. Render, `tapbuy-test`, Environment. Fill in `CONTACT_EMAIL`, `CONTACT_WHATSAPP` and `ALERT_EMAIL`. Do the same on
   `tapbuy-shop-test`.
2. Deploy **`tapbuy-test` first**, because it updates the database. Wait for "Live".
3. Deploy `tapbuy-shop-test`.
4. Log in as the owner and open `/admin/`. Connect your phone's code app **straight away**: until then, whoever has the
   password could connect theirs.
5. Check that `/healthz/` says `ok` on both.

## A real production, kept apart from the test

1. Buy the domain. Turn on two-step login at the registrar, Render, GitHub, Brevo and your email.
2. In Render make a new project for production: a **paid** PostgreSQL with backups, and two **paid** web services. Don't reuse
   the test database. Copy `render.yaml`'s settings with new names.
3. Settings on both:

| Name | Value |
|---|---|
| `SECRET_KEY` | A new one on each site. Never the test one |
| `DEBUG` | `False` |
| `SITE` | `vendor` or `customer` |
| `VENDOR_URL`, `CUSTOMER_URL` | The real addresses, with `https://` |
| `ALLOWED_HOSTS` | The site's own address |
| `DATABASE_URL` | The production database's internal address |
| `BREVO_API_KEY`, `EMAIL_FROM` | Production key, sender on your own domain |
| `CONTACT_EMAIL`, `CONTACT_WHATSAPP`, `ALERT_EMAIL` | Real ones |
| `PHOTOS_IN_DATABASE` | `True`, until cloud storage is ready. Without it Render loses every photo |
| `OWNER_EMAIL`, `OWNER_PASSWORD` | Vendor site only. Remove both after the first login |

4. Add the domain to each service. Wait for its certificate.
5. Brevo: verify the domain, and add the SPF, DKIM and DMARC records it gives you. Start DMARC at `p=none`.
6. Add an uptime checker for both `/healthz/` addresses, every 5 minutes. This also clears old visits once a day.

## Before every release

- [ ] GitHub shows green on `main`
- [ ] A backup was made today
- [ ] Migrations only add things. If one removes something, plan it separately
- [ ] `DEBUG` is `False`
- [ ] No test shops or logins in production

Then: vendor site, wait, customer site, `/healthz/`, place and cancel one order, watch the logs for 15 minutes.

## Going back

Render, the service, Deploys, the last good one, **Rollback**. Customer site first, then vendor. The new database columns in
this release are harmless to the older code, so leave them. Never run a migration backwards on real data. If data was harmed,
follow BACKUP_AND_DISASTER_RECOVERY.md.

Rollback on Render: NOT VERIFIED.
