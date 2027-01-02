# 4. Personal data

Read from the code on 1 January 2027. Legal views here are our reading, not advice. **LEGAL REVIEW REQUIRED.**

## How it moves

```text
 Customer --name, phone, address--> website --> database in Germany (Render)
 Vendor   --email, shop, Mobile Money--> vendor site --> the same database
 Our servers --vendor's or customer's email address, order number, item--> Brevo --> inbox
 Every visit --internet address--> Cloudflare --> Render (request logs)
 Customer --taps a link--> WhatsApp, Instagram and others (their own rules)
```

## What is kept

| Data | Whose | Why | Who sees it | Kept until |
|---|---|---|---|---|
| Name, phone, area, address, note, items on an order | Customer | To deliver it | That shop, and the owner of TapnBuy | The shop or account is deleted, or it's erased on request |
| Payment name and reference | Customer | To match a payment | That shop, and us | With the order |
| Price request: name, phone, note, price | Customer | To answer it | That shop, and us | As above |
| Review: stars, words, first name | Customer | Shown to shoppers | Everyone | Erased with the customer |
| Optional account: email, name, phone, address, baskets | Customer | Faster ordering | Us only. Shops can't tell | They delete it |
| Login: email, scrambled password | Vendor | To log in | Us. Nobody can read the password | They delete the account |
| Shop: WhatsApp, social pages, Mobile Money number and name | Vendor | Customers reach and pay them | Everyone. Payment details only after an order | They delete the shop |
| Costs, profit, sales | Vendor | Their own figures | That vendor, and us | They delete the shop |
| Sign-up list: name, WhatsApp, town, answers | Possible vendor | To invite them | Us | Asked to delete, or no longer needed |
| Report: words, phone or email | Reporter | To act on it | Us only | **No limit set.** Proposed: 2 years |
| Login and visit cookies | All | To work | Us | Two weeks for a login, up to a year for a buyer |
| Attempts: a scrambled copy of the internet address | All | To stop abuse | Us | Hours to two days |
| Views of an item | Nobody: a daily total | The vendor's figures | That vendor | Item is deleted |
| Internet addresses in server logs | All | Render's own logs | Us | **NOT VERIFIED.** Depends on the Render plan |

No Ghana Card, birth date, card number, location tracking or advertising data is collected.

## Who is responsible

- **For orders and customers:** the vendor decides who to sell to and why, so they appear to be the *data controller*, and TapnBuy
  the *data processor* acting for them.
- **For logins, optional customer accounts, the sign-up list and reports:** TapnBuy appears to be the controller.
- The line may be drawn differently, because TapnBuy designs the order form. The lawyer must confirm it.

## Registration with the Data Protection Commission

Published guidance says every data controller must register, and that processing without it is not allowed (Act 843, sections 27
and 53). It lasts two years. We found no exception for small businesses. **There is no evidence that TapnBuy is registered.**
Vendors may have to register too. Fees: not found. This is an action for the owner, before launch.

## Companies that handle it for us

| Company | What | Where | Agreement signed |
|---|---|---|---|
| Render | Everything | Frankfurt, Germany. A US company | NOT VERIFIED |
| Cloudflare, through Render | Visits | Worldwide | Render's |
| Brevo | Email addresses and email text, never a customer's name, phone or address | A French company | NOT VERIFIED |
| Google | Only when a seller uses its button: that they use TapnBuy. It tells us their email address and account number | Used for signing in | NOT VERIFIED |
| GitHub | Code only. No personal data was found | US | Not needed |

Sending data abroad needs the lawyer's view on Act 843. The privacy page now says it happens.

## How long to keep things: a proposal

| Data | Keep |
|---|---|
| Orders | While the shop is open. Tax law may require the vendor to keep records for years, so they download them first |
| Price requests without an order | 12 months |
| Sign-up list | 6 months after launch |
| Reports | 2 years |
| Backups | 4 weeks |

Only the last can be followed today without doing it by hand. Automatic deletion isn't built, because the periods need approval.

## People's rights

See, correct, erase, object, and stop marketing. Steps are in OPERATIONS_READINESS.md. Customers and vendors can delete their own
accounts. Erasing a customer at one shop removes their name, phone, address, notes, payment reference and review, and keeps the
sale's items and amounts.

**Marketing:** TapnBuy sends none. Messages to the sign-up list should only be about the thing they signed up for. Published
guidance on section 40 says marketing needs written agreement first. Vendors must not message old buyers with offers without it.

## The privacy page

Checked line by line against the code and corrected: storage in Germany, the three companies, how long things are kept, the
vendor's role, and reports. Still missing because nobody has supplied them: the legal name, address, registration number, and
contact for privacy requests.
