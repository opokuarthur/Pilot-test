"""Refuses requests that no real visitor sends, and tells browsers to run only our own scripts."""

from django.conf import settings
from django.http import HttpResponse

MAX_UPLOAD = 35 * 1024 * 1024  # A cover and a logo together, at 15 MB each, still fit.


class Guard:
    def __init__(self, get_response):
        self.get_response = get_response
        # The second lock on the door: we already escape everything people type, but if a script ever slipped
        # into a shop's name, the browser would refuse to run it. Forms may also lead to our other website.
        sites = " ".join(filter(None, ["'self'", settings.VENDOR_URL, settings.CUSTOMER_URL]))
        self.policy = "; ".join([
            "default-src 'self'",
            "img-src 'self' data: blob:",  # A photo the vendor has chosen but not saved yet.
            "style-src 'self' 'unsafe-inline'",  # Shop colours and chart bars are written on the page.
            "object-src 'none'",
            "base-uri 'none'",
            f"form-action {sites}",
            "frame-ancestors 'self'",
        ])  # fmt: skip

    def __call__(self, request):
        # PostgreSQL can't store this character, so it would only cause an error further in.
        if "\0" in request.path or "%00" in request.META.get("QUERY_STRING", ""):
            return HttpResponse("This address isn't right.", status=400, content_type="text/plain")
        length = request.META.get("CONTENT_LENGTH") or "0"
        if length.isdigit() and int(length[:12]) > MAX_UPLOAD:
            return HttpResponse("This is too big. Choose a photo under 15 MB.", status=413, content_type="text/plain")
        response = self.get_response(request)
        response.setdefault("Content-Security-Policy", self.policy)
        response.setdefault("Permissions-Policy", "camera=(), geolocation=(), microphone=(), payment=(), usb=()")
        return response
