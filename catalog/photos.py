from io import BytesIO

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, ImageOps

MAX_BYTES = 15 * 1024 * 1024
MAX_PIXELS = 60_000_000
LONGEST_SIDE = 1200


def prepare_photo(upload):
    """
    Turn an upload into a small, clean JPEG.

    Making a new picture also drops hidden details that phones save inside
    photos, such as where the photo was taken.
    """
    if upload.size > MAX_BYTES:
        raise ValidationError("This photo is too big. Choose one under 15 MB.")
    try:
        upload.seek(0)
        picture = Image.open(upload, formats=["JPEG", "PNG", "WEBP"])
        if picture.width * picture.height > MAX_PIXELS:
            raise ValidationError("This photo is too large. Take a screenshot of it and use that.")
        picture.thumbnail((LONGEST_SIDE, LONGEST_SIDE))
        picture = ImageOps.exif_transpose(picture)  # Phones store the rotation separately.
        if picture.mode != "RGB":
            see_through = picture.convert("RGBA")
            picture = Image.new("RGB", see_through.size, "white")
            picture.paste(see_through, mask=see_through.getchannel("A"))
        result = BytesIO()
        picture.save(result, "JPEG", quality=82, optimize=True)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
        raise ValidationError("We can't read this photo. Choose a JPG or PNG.") from error
    return ContentFile(result.getvalue(), name="photo.jpg")
