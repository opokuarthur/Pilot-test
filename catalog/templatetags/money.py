from django import template

register = template.Library()


@register.filter
def cedis(amount):
    """1200 becomes GH₵1,200 and 19.5 becomes GH₵19.50."""
    text = f"{abs(amount):,.2f}"
    return ("-" if amount < 0 else "") + "GH₵" + text.removesuffix(".00")


@register.filter
def commas(number):
    """1240 becomes 1,240."""
    return f"{number:,}"
