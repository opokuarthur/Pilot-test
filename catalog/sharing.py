"""How to post an item in each app. Every app has its own rules about links people can tap."""

from urllib.parse import quote

from .models import LinkTap
from .templatetags.money import cedis

App = LinkTap.App

STEPS = {
    App.WHATSAPP: {
        "steps": ["Tap the button below.", "Choose a chat, a group or My status, then send."],
        "note": "WhatsApp can switch off links from numbers people haven't saved. Ask customers to save your number.",
    },
    App.INSTAGRAM: {
        "steps": [
            "Copy the link and add your photo to your story.",
            "Tap the sticker button, choose Link and paste it.",
            "Change the sticker's words to something like Order here.",
        ],
        "note": "Links typed on a photo, in a caption or in a comment never open on Instagram. "
        "For a normal post, put your shop link in your bio and use the caption below.",
        "caption": True,
    },
    App.SNAPCHAT: {
        "steps": ["Copy the link and take or add your photo.", "Tap the paperclip, paste the link and attach it."],
    },
    App.TIKTOK: {
        "steps": ["Put your shop link in your bio.", "Post your video or photo with the caption below."],
        "note": "Links in TikTok captions don't open. TikTok usually offers a bio link only to business accounts "
        "or people with 1,000 followers. If you don't have it yet, write your shop address in your bio as text.",
        "caption": True,
    },
    App.FACEBOOK: {"steps": ["Copy the link and paste it into your post, story or chat."]},
    App.X: {"steps": ["Copy the link and paste it into your post."]},
}


def share_guides(item, link):
    """One guide per app. The apps this vendor uses most come first, and start open."""
    active = item.store.most_active
    offer = f"{item.name}, {cedis(item.price)}"
    guides = []
    for app, guide in STEPS.items():
        url = f"{link}?from={app.value}"
        guides.append({**guide, "app": app, "url": url, "open": app.value in active})
        if guide.get("caption"):
            guides[-1]["caption"] = f"{offer}. To order, tap the link in our bio."
        if app == App.WHATSAPP:
            guides[-1]["send"] = "https://wa.me/?text=" + quote(f"{offer}\nTap to order: {url}")
    guides.sort(key=lambda guide: not guide["open"])
    if not active:
        guides[0]["open"] = True
    return guides
