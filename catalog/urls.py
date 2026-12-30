from django.urls import path

from . import views

urlpatterns = [
    path("items/", views.items, name="items"),
    path("items/new/", views.item_add, name="item_add"),
    path("items/<int:pk>/", views.item_edit, name="item_edit"),
    path("items/<int:pk>/stock/", views.item_restock, name="item_restock"),
    path("items/<int:pk>/delete/", views.item_delete, name="item_delete"),
    path("items/<int:pk>/share/", views.item_share, name="item_share"),
]
