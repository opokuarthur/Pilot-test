# TapnBuy brand guidelines

TapnBuy helps independent online sellers in Ghana run their own shop from a link.
The brand should feel trustworthy, simple and professional: calm green, warm off-white,
clear type, good photos, and nothing decorative that has no job.

| What | Where |
| --- | --- |
| Design tokens (colours, type, spacing, shape) | `static/css/tokens.css` |
| Components for both sites | `static/css/site.css` |
| Logo files | `static/brand/` |
| Font | `static/fonts/inter.woff2` (licence beside it) |

Change a value in `tokens.css` and it changes everywhere. Components never contain their own HEX codes.

## 1. Logo

A shopping bag made of three pieces: a rim with a handle, and two sides. The space between them is a **T**.
In the name, the "n" is lighter, so "Tap" and "Buy" read as two actions.

| File | Use |
| --- | --- |
| `logo.svg` | Main logo, on white or off-white |
| `logo-light.svg` | On deep green or a dark plain ground |
| `logo-stacked.svg` | Full name, "TapnBuy Marketplace" |
| `wordmark.svg` | Name only, where the symbol is already nearby |
| `logo-ink.svg`, `logo-white.svg` | One colour: receipts, stamps, printing |
| `mark.svg`, `mark-light.svg` | Symbol only: small headers, loading |
| `app-icon.svg` | Phone home screen. Square, because phones round the corners |
| `favicon.svg` | Browser tab. No handle, so the T is clear at 16 px |
| `icons.svg` | All the icons. Use `includes/icon.html` |

- Keep empty space around it of at least half the symbol's width.
- Smallest height is 24 px. Below that, use `favicon.svg`.
- Don't recolour, tilt, stretch, outline or add a shadow. Don't place it on a busy photo.

## 2. Colour

| Token | HEX | Use |
| --- | --- | --- |
| `--forest` | `#153D30` | Main button, links, charts |
| `--forest-hover` | `#1F5443` | Main button when pointed at, current menu item |
| `--deep` | `#0D261E` | Seller menu, dark bands |
| `--sage` | `#A8B8AA` | Decoration, and text on `--deep` only |
| `--sage-soft` | `#E1E9E0` | Gentle highlight |
| `--paper` | `#F4F6F3` | Quiet ground behind panels |
| `--desk` | `#F6F6FB` | Behind the cards in the dashboard |
| `--gold` | `#F0A11B` | The accent: the front page, and the one thing to look at. Text on it is `--on-gold` `#1D1300` |
| `--gold-soft` | `#FDF0D8` | Gentle gold highlight |
| `--sand` | `#E7EBE6` | Behind photos |
| `--white` | `#FFFFFF` | Cards, shop pages |
| `--ink` | `#161A17` | Main text |
| `--mute` | `#5B615C` | Small and secondary text |
| `--line` | `#E2E6E1` | Thin dividing lines |
| `--edge` | `#868D87` | Borders of fields and choices |

| Status | Text | Ground | For |
| --- | --- | --- | --- |
| Good | `#1F6B47` | `#E3F0E8` | Paid, completed |
| Waiting | `#7D5200` | `#FBF0D9` | Not paid, low stock |
| Bad | `#B3261E` | `#FBE9E7` | Cancelled, mistakes, losses |
| Info | `#2C5282` | `#E6EDF5` | New |

- Text needs a contrast of at least 4.5 to 1. All pairs above pass. Sage on white is 1.9, so never use it for text there.
- Status always has a word. Colour alone is not enough.
- No gradients as decoration. Two exist: the soft light on the front page wall, and the wash under the line of the sales chart.
- Chart blue is `#1C6FB8`. It appears only in charts and on the vendor's initials.

## 3. Type

**Familjen Grotesk** (weight 500) for headlines on our own public pages. Sellers' own words never use it, because it lacks ɛ and ɔ. **Inter** everywhere else, in weights 400, 500 and 600. Of Inter, Manrope and Geist, it is the only one with ₵, ɛ and ɔ.

| Token | Size | Weight | Use |
| --- | --- | --- | --- |
| `--t-display` | 36 to 64 px | 600 | Shop cover, one per page |
| `--t-h1` | 26 to 32 px | 600 | Page title |
| `--t-h2` | 20 px | 600 | Section and card titles |
| `--t-h3` | 16 px | 600 | Names in lists |
| `--t-body` | 16 px | 400 | Reading text |
| `--t-label` | 15 px | 500 | Buttons, menus, field names |
| `--t-small` | 14 px | 400 | Notes and dates |

- Sentence case, no all-capitals.
- Money is written `GH₵1,280`. Amounts in lists use class `amount`, so digits line up on the right.
- Lines of reading text stay under about 70 characters.

## 4. Icons

24 px grid, 1.75 px line, rounded ends, no fill, text colour (`{% include "includes/icon.html" with name="orders" %}`). Menus show icon and word.
A button with only an icon needs an `aria-label`. No emoji as icons.

## 5. Buttons and forms

- `btn` main action, one per screen. `btn second` other actions. `btn quiet` small actions. `btn danger` deleting.
- `btn shop` is the main button on a seller's shop and uses the seller's colour.
- Buttons and fields are 48 px tall, icon buttons 44 px. Button words say what happens: "Post an item", not "Submit".
- A `box` is a card. A `card` is one item for sale.
- Fields have a label above, help below, and the mistake in words under the field.

## 6. Spacing and layout

`--s1` to `--s9`: 4, 8, 12, 16, 24, 32, 48, 64, 96 px. `--gutter` is the space at the sides of a page, 16 to 48 px.

## 7. Borders, corners and shadows

- Corners: 4 px (`--r1`) for buttons, fields, tags and photos; 8 px (`--r2`) for cards and dialogs.
- Cards have a 1 px line and no shadow. `--lift` is only for things that float over the page.

## 8. Customer side

The seller's shop comes first and TapnBuy stays in the background.

- Photos are 4:5 on `--sand`. They are the most colourful thing on the page.
- A seller can set a logo, a cover photo and one colour. The page then sets `--shop` and `--on-shop`:
  the colour is used only for the top strip, the cover, sale badges and `btn shop`.
- `--on-shop` is worked out, not chosen: white if it has at least 4.5 to 1 on the colour, otherwise black, which then always has it (`stores/colours.py`).
- A seller also chooses a theme: Osu, Adum or Labone (`stores/themes.py`, `static/css/themes.css`). A theme sets the
  heading font, the opening screen, the grid and the item page. Buttons, forms and order pages stay the same in every theme.
- Where a theme puts words on a photo, a dark fade sits under them, so any photo a seller adds still reads well.
- Show only promises the app keeps. No ratings, free delivery or returns unless the seller really offers them.

## 9. Seller side

- Order of a page: what needs doing, then numbers, then lists.
- One chart colour, `--forest`. Start at zero, thin grid lines, and the amount on touch or hover.
- Lists use `rows` inside a `box`. The four main numbers use `figures`.
- Empty pages say what will appear and give one button.
- Don't show menu items for things that aren't built.

## 10. Screen sizes

Most customers come on a phone, so check that size first.

| Size | Items across | Seller menu |
| --- | --- | --- |
| Phone, up to 760 px | 2 | Top, icon over word |
| Wider | As many as fit, 3 to 5 | Left side |

Check every page at 320, 390, 768 and 1280 px. Nothing may scroll sideways.

## 11. Loading

The logo taps and buys: a hand taps the bag, the lid opens, a shirt drops in, the lid closes (class `loader`, 2.2 seconds).

- `static/js/loading.js` shows it by itself after 0.4 seconds, for links and forms. Say what is happening with
  `data-loading="Placing your order"` on the form.
- On deep green, use `{% include "includes/loader.html" with look="light" %}`.
- With reduced motion switched on, it is a still logo.
