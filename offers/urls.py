from django.urls import path

from . import views

urlpatterns = [
    path("offers/", views.offers, name="offers"),
    path("offers/<int:pk>/answer/", views.offer_answer, name="offer_answer"),
]
