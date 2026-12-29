"""Keeps words readable on any colour a vendor picks for their shop."""


def _brightness(colour):
    """How bright a colour such as "#153d30" looks, from 0 (black) to 1 (white). The formula is the web standard's."""
    parts = [int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    red, green, blue = (part / 12.92 if part <= 0.04045 else ((part + 0.055) / 1.055) ** 2.4 for part in parts)
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def contrast(one, other):
    """1 is no difference and 21 is black on white. Normal text needs 4.5."""
    dark, light = sorted([_brightness(one), _brightness(other)])
    return (light + 0.05) / (dark + 0.05)


def text_on(colour):
    """White if it reads well. If not, black always does."""
    return "#ffffff" if contrast(colour, "#ffffff") >= 4.5 else "#000000"
