# Design system

The live values are in `static/css/tokens.css`. The front page has its own file, `static/css/front.css`.

Two things changed when this was built:

- **The dashboard** follows the layout the owner chose: a dark top bar with search, a light menu (228 px), white cards with 12 px corners on `#f6f6fb`, and a blue sales chart. On a phone the menu is a bar of six along the bottom.
- **Dashboard titles** use Inter. Familjen Grotesk is for our public pages.

The side panel and the message with Undo are still proposals. They are not built.

## Colour

| Name | Value | Use |
| --- | --- | --- |
| Forest | `#153d30` | Brand fields, main button in the dashboard, chart bars |
| Forest hover | `#1f5443` | The same button under a mouse |
| Deep | `#0d261e` | Footer |
| Gold | `#f0a11b` | The thread, new things, main button on the website. Text on it is always dark |
| Gold soft | `#fdf0d8` | Behind the word "New" |
| Ink | `#161a17` | Text |
| Mute | `#5b615c` | Second-level text |
| Edge | `#868d87` | Borders of fields |
| Line | `#e2e6e1` | Dividers |
| Ground | `#f4f6f3` | Behind the dashboard |
| White | `#ffffff` | Pages |

State colours always come with a word, never alone: good `#1f6b47`, waiting `#7d5200`, problem `#b3261e`, in progress `#2c5282`. Focus ring `#1d5fd6`, 2 px.

## Type

| Use | Font | Size | Weight | Line height | Letter spacing |
| --- | --- | --- | --- | --- | --- |
| Website headline | Familjen Grotesk | 52 to 160 px | 500 | 0.87 | -0.05em |
| Section heading | Familjen Grotesk | 36 to 72 px | 500 | 1 | -0.035em |
| Statement | Familjen Grotesk | 28 to 62 px | 500 | 1.08 | -0.03em |
| Dashboard page title | Familjen Grotesk | 20 px | 600 | 1.2 | -0.015em |
| Figures | Familjen Grotesk | 22 to 30 px | 600 | 1.15 | -0.02em |
| Website text | Inter | 17 px | 400 | 1.5 | 0 |
| Dashboard text | Inter | 14 px, 15 px on phones | 400 and 500 | 1.5 | 0 |
| Small | Inter | 12 to 13 px | 400 | 1.4 | 0 |

Numbers in columns use equal-width figures, so they line up. Fields are 16 px on phones, or iPhones zoom in.

## Space, grid and edges

- Steps: 4, 8, 12, 16, 24, 32, 48, 64, 96 px. Website sections use 80 to 176 px.
- Side margin: 16 px on a phone, up to 56 px on a laptop.
- Website: photos run to the edge. Text lines stay under about 70 letters.
- Dashboard: 224 px menu, and the page takes the rest.
- Shop: 4 columns, then 3, then 2, with 4 px between photos (2 px on a phone).
- Corners: 4 px for website buttons, 6 px for dashboard buttons, 8 px for panels, 0 in this shop look.
- Shadows: only under a side panel, which really is above the page.

## Parts

| Part | Rules |
| --- | --- |
| Buttons | One main button for each view. 48 px on the website, 36 px in the dashboard, 44 px or more on phones. Shrinks slightly when pressed |
| Fields | The label is above and always visible. The error goes below and says how to fix it. It clears as soon as the field is filled |
| Menu | Left on a laptop, icons only on a tablet, five at the bottom on a phone with Post in the middle |
| Tables | No box. Thin lines. Numbers on the right. On a phone, each row becomes two short lines |
| Filters | Words with a count. Search on the right, or first on a phone |
| Side panel | For one order, stock or sharing. Comes from the right, or from the bottom on a phone. Esc closes it |
| Status words | New, Getting ready, Delivered, Sold out, Not paid |
| Messages | One line at the bottom with Undo, in place of "Are you sure?" |
| Charts | One colour. At most three lines across. A gold mark shows the same day a month earlier. Exact figures appear under the finger or mouse |
| Empty pages | What belongs here, and one way forward |
| Icons | The existing set, 24 px grid, same thin line. Always with a word, except in the tablet menu, which names them on hover |

## Widths to design for

390 (phone), 1024 (tablet), 1440 (laptop). Layout changes at 760, 1080 and 1180 px.

## Movement

See [MOTION_DIRECTION.md](MOTION_DIRECTION.md).

## Access

Text has at least 4.5 to 1 contrast (3 to 1 when large). Everything works from the keyboard, with a visible ring. Every photo of an item has a description.

## The prototypes

Open `prototype/redesign/index.html` from a local web server. It leads to `marketing.html`, `dashboard.html` and `storefront.html`. All shops, people, prices and numbers in them are made up.

Checked at 1440, 1024 and 390 pixels: no sideways scrolling, no script errors, no low-contrast plain text, and the main steps work (ordering, form errors, search, confirming an order with undo, changing stock). White text placed over photos was judged by eye. They were tested in Chromium only, not on real phones or in Safari.

Not built in the prototypes: posting an item, answering a price request, settings and the customers page.
