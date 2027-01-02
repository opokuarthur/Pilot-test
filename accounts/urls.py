from django.contrib.auth import views as auth
from django.urls import path

from . import owner, views
from .forms import LoginForm

urlpatterns = [
    path("signup/", views.signup, name="signup"),
    path("start/", views.start, name="start"),
    path(
        "login/",
        auth.LoginView.as_view(
            template_name="accounts/login.html", authentication_form=LoginForm, redirect_authenticated_user=True
        ),
        name="login",
    ),
    path("owner/", owner.owner_check, name="owner_check"),
    path("dashboard/account/", views.login_details, name="login_details"),
    path("dashboard/account/password/", views.PasswordChange.as_view(), name="password_change"),
    path("dashboard/account/delete/", views.account_delete, name="account_delete"),
    path("google/", views.google_start, name="google_start"),
    path("google/back/", views.google_back, name="google_back"),
    path("account/email/code/", views.email_code, name="email_code"),
    path("account/email/", views.email_change, name="email_change"),
    path("account/email/send/", views.email_send, name="email_send"),
    path("account/email/confirm/<str:token>/", views.email_confirm, name="email_confirm"),
    path("logout/", auth.LogoutView.as_view(), name="logout"),
    # Django checks the reset links for us: each one works once and then expires.
    path(
        "password-reset/",
        views.PasswordReset.as_view(),
        name="password_reset",
    ),
    path(
        "password-reset/sent/",
        auth.PasswordResetDoneView.as_view(template_name="accounts/password_reset_sent.html"),
        name="password_reset_done",
    ),
    path(
        "reset/<uidb64>/<token>/",
        views.PasswordResetConfirm.as_view(),
        name="password_reset_confirm",
    ),
    path(
        "reset/done/",
        auth.PasswordResetCompleteView.as_view(template_name="accounts/password_reset_complete.html"),
        name="password_reset_complete",
    ),
]
