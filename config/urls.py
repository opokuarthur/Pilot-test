from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from django.views.generic import TemplateView

from catalog import samples, storefront
from catalog.storage import photo
from offers import storefront as bargaining
from orders import storefront as ordering
from stores.reports import report
from stores.views import theme_use

from .health import healthz

PAGES = ["pricing", "about", "help", "contact", "terms", "privacy"]

urlpatterns = [
    path("", storefront.home, name="home"),
    path("healthz/", healthz, name="healthz"),
    path("report/<slug:store_slug>/", report, name="report"),
    path("shops/", storefront.shops, name="shops"),
    path("items/", storefront.market, name="market"),
    path("themes/<slug:theme>/", samples.theme_page, name="theme_page"),
    path("themes/<slug:theme>/shop/", samples.sample_shop, name="sample_shop"),
    path("themes/<slug:theme>/shop/<slug:item_slug>/", samples.sample_item, name="sample_item"),
    path("themes/<slug:theme>/use/", theme_use, name="theme_use"),
    *[path(f"{page}/", TemplateView.as_view(template_name=f"pages/{page}.html"), name=page) for page in PAGES],
    path("", include("accounts.urls")),
    path("", include("shoppers.urls")),
    path("", include("early.urls")),
    path("dashboard/", include("stores.urls")),
    path("dashboard/", include("catalog.urls")),
    path("dashboard/", include("orders.urls")),
    path("dashboard/", include("offers.urls")),
    path("offer/<slug:token>/", bargaining.offer_page, name="offer_page"),
    path("offer/<slug:token>/take/", bargaining.offer_take, name="offer_take"),
    path("offer/<slug:token>/order/", ordering.offer_checkout, name="offer_checkout"),
    path("order/<slug:token>/", ordering.order_track, name="order_track"),
    path("order/<slug:token>/paid/", ordering.order_say_paid, name="order_say_paid"),
    path("order/<slug:token>/review/", ordering.order_review, name="order_review"),
    path("cart/<slug:store_slug>/", ordering.basket_page, name="basket"),
    path("cart/<slug:store_slug>/order/", ordering.basket_checkout, name="basket_checkout"),
    path("orders/", ordering.all_orders, name="all_orders"),
    path("orders/<slug:store_slug>/", ordering.my_orders, name="my_orders"),
    path("admin/", admin.site.urls),
    path("photo/<path:name>", photo, name="photo"),
    # Shows uploaded photos on your own computer. Does nothing when DEBUG is off.
    *static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT),
    # Shop addresses match almost any word, so they must stay last.
    path("<slug:store_slug>/", storefront.shop_page, name="shop_page"),
    path("<slug:store_slug>/<slug:item_slug>/", storefront.item_page, name="item_page"),
    path("<slug:store_slug>/<slug:item_slug>/choose/", ordering.item_choose, name="item_choose"),
    path("<slug:store_slug>/<slug:item_slug>/order/", ordering.checkout, name="checkout"),
    path("<slug:store_slug>/<slug:item_slug>/offer/", bargaining.ask, name="offer_ask"),
]
