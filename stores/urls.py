from django.urls import path

from catalog.storefront import shop_preview

from . import views

urlpatterns = [
    path("", views.dashboard, name="dashboard"),
    path("new-store/", views.store_create, name="store_create"),
    path("new-store/check/", views.store_check, name="store_check"),
    path("store/", views.store_edit, name="store_edit"),
    path("store/delete/", views.store_delete, name="store_delete"),
    path("theme/", views.theme_edit, name="theme_edit"),
    path("theme/customise/", views.look_edit, name="look_edit"),
    path("theme/preview/", shop_preview, name="shop_preview"),
    path("delivery/add/", views.zone_add, name="zone_add"),
    path("delivery/<int:pk>/", views.zone_edit, name="zone_edit"),
    path("delivery/<int:pk>/remove/", views.zone_delete, name="zone_delete"),
]
