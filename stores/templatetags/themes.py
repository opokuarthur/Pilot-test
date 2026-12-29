from django import template
from django.templatetags.static import static

register = template.Library()


@register.simple_tag
def theme_photo(*parts):
    """{% theme_photo "osu" "phone" %}: the address of a picture in static/img/themes."""
    return static(f"img/themes/{'/'.join(parts)}.webp")
