"""
What each kind of item needs when a seller posts it: shoes come in 42, perfume in 50ml, and a bag often has no size.

One list for the whole site. The names of the kinds are in Item.Category. To change which sizes a kind offers,
change it here. Sellers can always type their own.
"""

import re

ONE_SIZE = "One size"


def _each(words, *sizes):
    return [words.format(size) for size in sizes]


LETTERS = ("S, M, L", ["XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL"])
UK = ("UK sizes", _each("UK {}", 6, 8, 10, 12, 14, 16, 18, 20, 22, 24))
WAIST = ("Waist", _each("Waist {}", 26, 28, 30, 32, 34, 36, 38, 40, 42, 44))
KIDS = ("Kids", [
    "0-3 months", "3-6 months", "6-12 months", "1-2 years", "3-4 years", "5-6 years", "7-8 years", "9-10 years",
    "11-12 years", "13-14 years",
])  # fmt: skip
SHOES = ("Adults", _each("{}", *range(35, 48)))
SHOES_UK = ("UK sizes", _each("UK {}", *range(3, 13)))
SHOES_KIDS = ("Kids", _each("{}", *range(18, 35)))
BY_EYE = ("Sizes", ["Small", "Medium", "Large"])

# sizes: groups of buttons. The first group shows first.
# one:   what to call the number when there are no sizes.
# ask:   what the customer is asked to choose.
# split: bigger ones usually cost more, and an item has one price. So we say so.
KINDS = {
    "clothes": {
        "example": "Black shirt", "sizes": [LETTERS, UK, WAIST, KIDS], "one": "Free size", "ask": "Choose your size",
        "hint": "Tap every size you have. If it's free size, just enter how many.",
        "about": "The fabric, the length and how it fits.",
    },
    "shoes": {
        "example": "White trainers", "sizes": [SHOES, SHOES_UK, SHOES_KIDS], "one": "How many",
        "ask": "Choose your shoe size", "hint": "Tap every shoe size you have.",
        "about": "What they're made of, the heel height, and whether they fit small or big.",
    },
    "thrift": {
        "example": "Vintage denim jacket", "sizes": [LETTERS, UK, WAIST, ("Shoes", SHOES[1]), KIDS], "one": "How many",
        "ask": "Choose your size", "hint": "Tap the size on the label, or the size it fits. Only one of it? Leave it at 1.",
        "about": "Its condition, any marks or repairs, and the chest, waist and length in inches.",
    },
    "bags": {
        "example": "Brown tote bag", "sizes": [BY_EYE], "one": "How many", "ask": "Choose a size",
        "hint": "Most bags come in one size. Just enter how many you have.",
        "about": "What it's made of, how wide and tall it is, and how long the strap is.",
    },
    "accessories": {
        "example": "Gold hoop earrings", "one": "How many", "ask": "Choose your size",
        "sizes": [("Rings (US)", _each("US {}", *range(4, 13))), ("Belts", _each("{}", *range(28, 47, 2))), BY_EYE],
        "hint": "Watches, chains and earrings don't need a size. Just enter how many you have.",
        "about": "What it's made of, whether it fades, and whether it can be adjusted.",
    },
    "perfume": {
        "example": "Vanilla perfume", "one": "How many", "ask": "Choose a bottle size", "split": True,
        "sizes": [("Bottles", _each("{}ml", 30, 50, 75, 80, 90, 100, 125, 150, 200)),
                  ("Oils and small ones", _each("{}ml", 2, 3, 5, 6, 8, 10, 12, 15, 20))],
        "hint": "Tap the size of the bottle, then enter how many you have.",
        "about": "What it smells like, how long it lasts, and whether it's sealed.",
    },
    "beauty": {
        "example": "Shea body butter", "one": "How many", "ask": "Choose one", "split": True,
        "sizes": [("Liquid", _each("{}ml", 15, 30, 50, 100, 150, 200, 250, 400, 500)), ("Weight", _each("{}g", 15, 30, 50, 100, 200, 250, 500))],
        "hint": "Tap the size on the pack. For make-up, type each shade instead.",
        "about": "What it does, what's in it, which skin it suits and when it expires.",
    },
    "hair": {
        "example": "Body wave wig", "one": "How many", "ask": "Choose a length", "split": True,
        "sizes": [("Length", _each("{} inches", *range(8, 33, 2)))],
        "hint": "Tap every length you have.",
        "about": "Human hair or synthetic, the lace, the density and the colour.",
    },
    "phones": {
        "example": "Wireless earbuds", "one": "How many", "ask": "Choose one", "split": True,
        "sizes": [("Storage", ["32GB", "64GB", "128GB", "256GB", "512GB", "1TB"])],
        "hint": "For phones, tap the storage. For cases, type each phone it fits. For the rest, just enter how many.",
        "about": "New or used, what's in the box, the battery, and any guarantee.",
    },
    "home": {
        "example": "Set of 6 glasses", "one": "How many", "ask": "Choose a size", "split": True,
        "sizes": [BY_EYE, ("Beds", ["Single", "Double", "Queen", "King"])],
        "hint": "No sizes? Just enter how many you have.",
        "about": "What it's made of, how big it is, and what comes with it.",
    },
    "lights": {
        "example": "LED strip lights", "one": "How many", "ask": "Choose one", "split": True,
        "sizes": [("Strip length", _each("{}m", 1, 2, 3, 5, 10, 15, 20, 30)),
                  ("Colour", ["Warm white", "White", "Blue", "Red", "Green", "Pink", "Purple", "Changes colour"]),
                  ("Ring lights", _each("{} inches", 8, 10, 12, 14, 18)), ("Bulbs", _each("{}W", 5, 7, 9, 12, 15, 18))],
        "hint": "For strip lights, tap the length. For lights in different colours, tap Colour. No sizes? Just enter how many.",
        "about": "The colours, how it plugs in, whether it has a remote or app, and if it can go outside.",
    },
    "food": {
        "example": "Homemade shito", "one": "How many", "ask": "Choose a size", "split": True,
        "sizes": [("Packs", BY_EYE[1]), ("Weight", ["100g", "250g", "500g", "1kg", "2kg", "5kg"]),
                  ("Drinks", ["250ml", "330ml", "500ml", "1 litre", "1.5 litres", "5 litres"])],
        "hint": "Tap the sizes you have, or just enter how many.",
        "about": "What's in it, including nuts, how long it keeps and how to store it.",
    },
    "other": {
        "example": "Scented candle", "sizes": [BY_EYE], "one": "How many", "ask": "Choose one",
        "hint": "No sizes? Just enter how many you have. You can also type your own.",
        "about": "What it's made of, how big it is, and what comes with it.",
    },
}  # fmt: skip

OTHER = "other"
LETTER_ORDER = [size.lower() for size in ["XS", "S", "M", "L", "XL", "XXL", "3XL", "XXXL", "4XL", "Small", "Medium", "Large"]]
UNITS = ["", "month", "year", "inche", "w", "m", "ml", "litre", "g", "kg", "gb", "tb"]


def in_order(sizes):
    """Small to big: S before L, 41 before 42, 30ml before 100ml, 500g before 1kg. Other words come last, as they were."""

    def place(size):
        size = size.lower()
        if size in LETTER_ORDER:
            return (0, LETTER_ORDER.index(size), "", 0)
        number = re.fullmatch(r"([a-z ]*)(\d{1,9}(?:\.\d{1,9})?)(?:-\d+)? ?([a-z]*)", size, re.ASCII)
        if number and number[3].rstrip("s") in UNITS:
            return (1, UNITS.index(number[3].rstrip("s")), number[1], float(number[2]))
        return (2, 0, "", 0)

    return sorted(sizes, key=place)


def size_words(size):
    """How to say a size in a sentence: "Size 42", but "50ml", "5m" and "12 inches" speak for themselves."""
    if size == ONE_SIZE:
        return ""
    return f"Size {size}" if re.fullmatch(r"(UK |US |EU )?[\d./-]+|\d?X+[SL]|[SML]", size, re.I) else size


def size_ask(kind):
    return KINDS.get(kind, KINDS["clothes"])["ask"]


def of_size(size):
    """For the middle of a sentence. Nothing for an item without sizes."""
    return "" if size == ONE_SIZE else f" in {size}"


def capital(words):
    return words[:1].upper() + words[1:]


def for_customers(choices, used, other=""):
    """The kinds a shop really has. "Something else" becomes what the seller said it is."""
    names = {**dict(choices), OTHER: capital(other) or "More"}
    return [(key, names[key]) for key, _ in choices if key in used]
