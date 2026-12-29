"""
Keeps photos in the database. Only for the free test version, where the
server's own files disappear whenever it sleeps. At launch, photos move to
Cloudflare R2 and this file, StoredPhoto and the "photo" page can be deleted.
"""

from django.core.files.base import ContentFile
from django.core.files.storage import Storage
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.views.decorators.http import require_safe


class DatabaseStorage(Storage):
    @property
    def photos(self):
        from .models import StoredPhoto  # Models aren't ready yet when Django loads this file.

        return StoredPhoto.objects

    def _open(self, name, mode="rb"):
        photo = self.photos.filter(name=name).first()
        if photo is None:
            raise FileNotFoundError(name)
        return ContentFile(bytes(photo.data), name=name)

    def _save(self, name, content):
        content.seek(0)
        self.photos.create(name=name, data=content.read())
        return name

    def exists(self, name):
        return self.photos.filter(name=name).exists()

    def delete(self, name):
        self.photos.filter(name=name).delete()

    def url(self, name):
        return reverse("photo", args=[name])


@require_safe
def photo(request, name):
    from .models import StoredPhoto

    stored = get_object_or_404(StoredPhoto, name=name)
    # Every photo is a JPEG that we made ourselves, under a name that is never used again,
    # so phones can keep their copy for a long time.
    headers = {"Cache-Control": "public, max-age=31536000, immutable"}
    return HttpResponse(bytes(stored.data), content_type="image/jpeg", headers=headers)
