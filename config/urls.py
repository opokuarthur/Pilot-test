from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from django.views.generic import TemplateView

from catalog import storefront
from orders import storefront as ordering

urlpatterns = [
    path("", TemplateView.as_view(template_name="home.html"), name="home"),
    path("", include("accounts.urls")),
    path("dashboard/", include("stores.urls")),
    path("dashboard/", include("catalog.urls")),
    path("dashboard/", include("orders.urls")),
    path("order/<slug:token>/", ordering.order_track, name="order_track"),
    path("admin/", admin.site.urls),
    # Shows uploaded photos on your own computer. Does nothing when DEBUG is off.
    *static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT),
    # Shop addresses match almost any word, so they must stay last.
    path("<slug:store_slug>/", storefront.shop_page, name="shop_page"),
    path("<slug:store_slug>/<slug:item_slug>/", storefront.item_page, name="item_page"),
    path("<slug:store_slug>/<slug:item_slug>/order/", ordering.checkout, name="checkout"),
]
