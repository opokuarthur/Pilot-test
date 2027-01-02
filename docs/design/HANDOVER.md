# Handover: new look, January 2027

On the branch `claude/kind-mccarthy-2xpfpw`. Not on `main` and not live.

## What changed

| Part | Change |
| --- | --- |
| Front page | New from top to bottom, with a scroll story built from real features |
| Analytics | The layout the owner chose: four figures, a smooth chart against the period before, four links and one thing to do next. "Today" is drawn by the hour |
| Whole dashboard | Dark top bar with search and new-order bell, light menu, and a bottom menu on phones. "Post an item" is now on the Items page too |
| Pricing, About, log in, sign up | New pages in the same style |
| Item page in shops | Says "Choose a size first" when none is chosen. On phones, "Order now" stays within reach |
| All our pages | New headline font, stitched links, new footer |

No database change. No new Python package. Added: ScrollTrigger 3.15.1 (18 KB), which works with the GSAP file we had, and the Familjen Grotesk font (17 KB).

## Two new figures, and what they mean

- **Item views**: how many times item pages were opened. It is not a count of people.
- **Conversion rate**: orders for every 100 item views. Orders the seller added by hand are left out. Below 50 views it says it is too early to tell.

## Where things are

| | |
| --- | --- |
| Front page | `templates/home.html`, `static/css/front.css`, `static/js/front.js`, `static/js/motion.js` |
| Analytics figures | `orders/reports.py` |
| Dashboard frame | `templates/stores/base.html` |
| Chart | `templates/includes/chart.html` |
| Item page | `templates/storefront/item.html`, `static/js/item.js` |

Design notes: [SHOPIFY_STUDY.md](SHOPIFY_STUDY.md), [CREATIVE_DIRECTION.md](CREATIVE_DIRECTION.md), [MOTION_DIRECTION.md](MOTION_DIRECTION.md) with the storyboard, [ASSET_LIBRARY.md](ASSET_LIBRARY.md).

## What was checked

In Chromium, on a test copy with made-up orders.

| Check | Result |
| --- | --- |
| Automated tests | 470 pass |
| Front page at 1920, 1440, 1280 by 560, 1024, 390 and 360 px | No sideways scroll, broken pictures or script errors |
| Front page with reduced motion, and without JavaScript | Everything can be read |
| Front page weight | 234 KB to start on a phone, about 530 KB to the end. 412 KB to start on a large screen |
| Things jumping while loading | 0.04 at worst. Under 0.1 is good |
| 23 pages at 1440 and 390 px | All open, nothing wider than the screen |
| Links on those pages | 150 opened, none broken |
| Buying | Search, sort, size, basket and the delivery form work at both sizes |
| Analytics | Period menu, bell, search and chart figures work |

## Not checked

- Safari, Firefox and real phones. Open the front page on an iPhone before launch.
- A slow Ghanaian connection. The weights above are measured, the waiting time is not.
- A screen reader, from start to finish.

## Known limits

- No filmed video exists. Briefs are in MOTION_DIRECTION.md.
- The dashboard pictures on the front page are photographs. Take them again when the dashboard changes.
- White words on shop cover photos depend on the seller's photo. A dark layer helps, but a very bright photo could still be hard to read.

## Needed from the owner

1. Photos or film of a real seller, with their written permission.
2. Contact details for the Contact page.
3. Real words from sellers, once there are some.
4. Yes or no to several photos for each item. It needs a database addition.
