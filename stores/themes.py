"""
The looks a vendor can choose for their shop.

A theme only changes how a shop looks: its fonts, opening photos and grid. Every shop
uses the same pages underneath, so changing theme can never lose an item or an order.
The styles are in static/css/themes.css.

"photos" is how many photos open the shop: the cover, then the newest items.
"""

THEMES = {
    "osu": {
        "name": "Osu",
        "for": "Men's clothes",
        "line": "Dark, wide and confident, for streetwear and menswear.",
        "photos": 3,
        "points": [
            ("Three photos up front", "Your cover sits beside your two newest items, so the shop changes each time you post."),
            ("Four items in a row", "Customers see more of your clothes before they scroll."),
            ("Made for tall phone photos", "Pictures taken on your phone fit without cutting off heads or hems."),
        ],
    },
    "adum": {
        "name": "Adum",
        "for": "Shoes",
        "line": "Your shop colour fills the screen and the shoes do the talking.",
        "photos": 1,
        "points": [
            ("One big colour", "Pick your shop colour and the whole opening changes to match."),
            ("Square tiles, edge to edge", "Shoes and bags sit large in a clean grid with no gaps."),
            ("Bold, narrow headings", "Long item names still fit on a small phone."),
        ],
    },
    "labone": {
        "name": "Labone",
        "for": "Women's clothes",
        "line": "Soft and elegant, like the first pages of a magazine.",
        "photos": 2,
        "points": [
            ("Two tall photos together", "Your cover and your newest item open the shop side by side."),
            ("Your line in the middle", "What you write about your shop gets its own quiet space."),
            ("Room around every dress", "Three wide columns, with names and prices centred below."),
        ],
    },
}  # fmt: skip

DEFAULT_THEME = "osu"
# Until a vendor chooses a theme, we use the one that suits the first thing they sell. The rest get DEFAULT_THEME.
SUITS = {"shoes": "adum", "bags": "adum"} | dict.fromkeys(["accessories", "perfume", "beauty", "hair"], "labone")
THEME_CHOICES = [(slug, theme["name"]) for slug, theme in THEMES.items()]
