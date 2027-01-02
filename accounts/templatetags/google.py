from django import template

from accounts import google

register = template.Library()


@register.inclusion_tag("accounts/google_button.html", takes_context=True)
def google_button(context, label):
    """Shows nothing until Google is set up. Inside Instagram or TikTok it says what to do instead."""
    request = context["request"]
    return {
        "label": label,
        "ready": google.ready(),
        "blocked": google.in_app_browser(request),
        "next": context.get("next", ""),
    }
