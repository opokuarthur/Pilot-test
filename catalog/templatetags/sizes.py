from django import template

from catalog import kinds

register = template.Library()


@register.filter
def size_words(size, after=""):
    """ "Size 42", "50ml", or nothing for an item without sizes. The second part is added only if there is one."""
    words = kinds.size_words(size)
    return words + after if words else ""


@register.filter
def size_ask(kind):
    return kinds.size_ask(kind)
