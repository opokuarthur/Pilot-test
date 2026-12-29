from django.urls import path

from . import views

urlpatterns = [
    path("", views.dashboard, name="dashboard"),
    path("new-store/", views.store_create, name="store_create"),
    path("store/", views.store_edit, name="store_edit"),
    path("theme/", views.theme_edit, name="theme_edit"),
    path("delivery/add/", views.zone_add, name="zone_add"),
    path("delivery/<int:pk>/", views.zone_edit, name="zone_edit"),
    path("delivery/<int:pk>/remove/", views.zone_delete, name="zone_delete"),
]
