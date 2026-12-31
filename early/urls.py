from django.urls import path

from . import views

urlpatterns = [
    path("join/", views.join, name="join"),
    path("join/done/", views.join_done, name="join_done"),
    path("join/list/", views.join_list, name="join_list"),
    path("join/list/download/", views.join_download, name="join_download"),
]
