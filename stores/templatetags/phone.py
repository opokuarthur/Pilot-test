from django import template

register = template.Library()


@register.filter
def local_phone(number):
    """+233555550142 becomes 055 555 0142, the way people read it in Ghana."""
    if number.startswith("+233") and len(number) == 13:
        return f"0{number[4:6]} {number[6:9]} {number[9:]}"
    return number
