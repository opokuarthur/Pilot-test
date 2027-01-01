# 9. When something goes wrong

Person in charge: `[NAME, PHONE]`. Backup person: `[NAME, PHONE]`. Lawyer: `[NAME, PHONE]`.

## Every time

1. Write down when it was noticed and by whom. Keep a list of what you do and when.
2. Stop the harm first. Then find out why.
3. Don't delete logs or accounts. Take copies.
4. Decide if anyone's personal details were seen, lost or changed. If you aren't sure, treat it as yes.

## Stop the harm

| What happened | Do this |
|---|---|
| The owner's account was taken | Put a new `OWNER_PASSWORD` in Render, set `OWNER_NEW_PHONE` to `True`, deploy, turn it off, connect your phone again |
| A vendor's account was taken | In the admin, untick "active" on their login. That also hides the shop. Then help them reset the password and check the Mobile Money number |
| A dishonest shop | Admin, Stores, tick it, "Close these shops to customers". Keep the reports |
| Brevo key leaked | Make a new one in Brevo, delete the old one, put it in Render on both sites |
| Database password leaked | Change it in Render, then restart both sites |
| `SECRET_KEY` leaked | Make a new one. Everyone is logged out, and guests' browsers forget their orders |
| The site leaks or breaks data | Suspend both services in Render |
| The site is down | Render's status page, then the logs, then roll back (see the deployment runbook) |

## Who has to be told

LEGAL REVIEW REQUIRED for all of this. Ask the lawyer the same day.

- **Data Protection Commission and the people affected.** Act 843 requires notice when someone may have got hold of personal
  details without permission. Our reading is section 31, as soon as reasonably possible. The exact words were not confirmed.
- **The computer emergency team.** Published summaries of Act 1038, section 47, give 24 hours from noticing for the person in
  charge of an institution. Whether it applies to a company this size must be confirmed. Until then, assume it does.
- **Vendors**, if their customers' details are involved. They have duties of their own.
- **The police**, for theft or fraud.

What to say: what happened, when, which details, what we've done, what they should do, and how to reach us. Only facts.

## Afterwards, within a week

Write one page: what happened, why, what was fixed, which test now catches it. Add it to the risk register.

Practise this once before launch: NOT DONE.
