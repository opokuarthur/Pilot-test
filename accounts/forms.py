from django import forms
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.forms import AuthenticationForm, BaseUserCreationForm

from . import limits
from .models import User, clean_email


class SignUpForm(BaseUserCreationForm):
    class Meta:
        model = User
        fields = ["email"]
        widgets = {"email": forms.EmailInput(attrs={"autocomplete": "email"})}
        error_messages = {"email": {"unique": "This email already has an account. Log in instead."}}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["password1"].help_text = "At least 8 characters, and not only numbers."
        self.fields["password2"].label = "Type the password again"
        self.fields["password2"].help_text = ""

    def clean_email(self):
        return clean_email(self.cleaned_data["email"])


class LimitedLogin:
    """Stops someone from trying password after password. The same message shows whether or not the account exists."""

    def clean(self):
        email, ip = clean_email(self.cleaned_data.get("username")), limits.visitor_ip(self.request)
        if email and self.cleaned_data.get("password") and not limits.allow_login(email, ip):
            raise forms.ValidationError("Too many tries. Please wait an hour, or reset your password to log in now.")
        data = super().clean()  # Stops here if the password is wrong.
        if self.get_user():
            limits.forget_login(email, ip)
        return data


class AdminLoginForm(LimitedLogin, AdminAuthenticationForm):
    pass


class LoginForm(LimitedLogin, AuthenticationForm):
    # Django always calls this field "username". For us it holds an email address.
    username = forms.EmailField(
        label="Email address", widget=forms.EmailInput(attrs={"autocomplete": "email", "autofocus": True})
    )
    error_messages = {
        **AuthenticationForm.error_messages,
        "invalid_login": "That email and password don't match. Please try again.",
    }


class EmailChangeForm(forms.ModelForm):
    """For fixing a typing mistake. It asks for the password, because whoever owns the email can take the account."""

    password = forms.CharField(
        label="your password", strip=False, widget=forms.PasswordInput(attrs={"autocomplete": "current-password"})
    )

    class Meta:
        model = User
        fields = ["email"]
        labels = {"email": "new email address"}
        widgets = {"email": forms.EmailInput(attrs={"autocomplete": "email"})}
        error_messages = {"email": {"unique": "This email already has an account."}}

    def clean_email(self):
        return clean_email(self.cleaned_data["email"])

    def clean_password(self):
        if not limits.allow("email change", self.instance.pk, most=10, within=limits.HOUR):
            raise forms.ValidationError("Too many tries. Please wait an hour.")
        if not self.instance.check_password(self.cleaned_data["password"]):
            raise forms.ValidationError("That isn't your password.")
        return ""
