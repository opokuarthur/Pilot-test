from django.urls import path

from . import views

urlpatterns = [
    path("account/", views.account, name="shopper_account"),
    path("account/sign-in/", views.sign_in, name="shopper_sign_in"),
    path("account/sign-in/code/", views.code, name="shopper_code"),
    path("account/sign-out/", views.sign_out, name="shopper_sign_out"),
    path("account/delete/", views.delete, name="shopper_delete"),
]
