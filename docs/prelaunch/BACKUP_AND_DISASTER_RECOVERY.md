# 8. Backups and recovery

**There is no backup of the online database that we know of.** Its free plan is deleted after about 30 days. This is the most
serious risk in the register (TNB-01).

## What to aim for

| | Target |
|---|---|
| Most work we could lose (RPO) | 24 hours on a daily copy. Minutes with Render's point-in-time recovery |
| Time to be back (RTO) | 2 hours |
| Who does it | The owner. Name a second person: `[NAME]` |

These are proposals. Nobody has agreed to them yet.

## Set it up

1. In Render, move the database to a paid plan. Check on its page that backups or point-in-time recovery are on.
2. Once a week, and before every deploy, also keep your own copy somewhere other than Render:

```bash
BACKUP_URL='the External Database URL' BACKUP_PASSWORD='a long password' scripts/backup.sh ~/tapnbuy-backups
```

Render refuses outside connections now (`ipAllowList: []`). Allow only your own address while you do it, then remove it. Use
`pg_dump` of the server's version or newer. The file is encrypted, but it holds customers' details: don't email it. Keep the
password in a password manager. Without it the copy is useless. Keep four weekly copies and delete older ones.

Photos are inside the database today, so a copy includes them. When they move to cloud storage, they need their own backup.

## Prove it works, every month

```bash
RESTORE_URL=postgres:///an_empty_database BACKUP_PASSWORD='the same password' scripts/restore_check.sh the-file.dump.enc
```

It refuses a database that isn't empty, so it can't overwrite the real one.

## The rehearsal on 1 January 2027

VERIFIED, on a local database with made-up data: 10 shops, 400 photos and 10,000 orders, 47 MB.

| Step | Result |
|---|---|
| Copy and encrypt | 3 seconds, 35 MB, readable only by its owner |
| Restore into an empty database | 1 second |
| Compare every row of every table | Identical |
| Run the app on the restored copy | Login, shop, photo and sales opened, and a new order was placed |
| Restore into a database that isn't empty | Refused |
| Restore with a wrong password | Refused |

Doing the same with a copy of the real database: **NOT VERIFIED**. It needs the owner.

## If the database is lost

1. Stop both sites in Render, so nobody orders into an empty shop.
2. Make a new database. Never restore over the old one.
3. Restore the newest copy with `restore_check.sh`, then check the counts.
4. Put its address in `DATABASE_URL` on both sites and start the vendor site first.
5. Open a shop, an order and the Sales page. Place a test order, then cancel it.
6. Tell vendors which hours may be missing. Write down what happened.
