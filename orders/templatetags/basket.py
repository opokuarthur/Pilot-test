from django import template

from orders import basket

register = template.Library()


@register.simple_tag(takes_context=True)
def basket_count(context, store):
    return basket.count(context["request"], store)
