from django import template

register = template.Library()


@register.filter
def cedis(amount):
    """1200 becomes GH₵1,200 and 19.5 becomes GH₵19.50."""
    text = f"{amount:,.2f}"
    return "GH₵" + text.removesuffix(".00")
