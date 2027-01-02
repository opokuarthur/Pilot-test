from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin

from .forms import AdminLoginForm
from .models import User

admin.site.login_form = AdminLoginForm  # The same limit on wrong passwords as the vendor login.


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    """Django's user admin expects a username, so we list our own fields."""

    ordering = ["email"]
    readonly_fields = ["email_confirmed_at", "google_id"]
    list_display = ["email", "email_confirmed_at", "first_name", "last_name", "phone", "is_staff"]
    search_fields = ["email", "first_name", "last_name", "phone"]
    fieldsets = [
        (None, {"fields": ["email", "password"]}),
        ("Personal details", {"fields": ["first_name", "last_name", "phone"]}),
        ("Permissions", {"fields": ["is_active", "is_staff", "is_superuser", "groups", "user_permissions"]}),
        ("Dates", {"fields": ["last_login", "date_joined", "email_confirmed_at", "confirm_by", "google_id"]}),
    ]
    add_fieldsets = [
        (None, {"classes": ["wide"], "fields": ["email", "usable_password", "password1", "password2"]}),
    ]
