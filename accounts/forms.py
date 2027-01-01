from django import forms
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.forms import AuthenticationForm, BaseUserCreationForm, PasswordChangeForm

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


class PasswordField(forms.CharField):
    """For asking again, before something a stranger with an unlocked phone must not do."""

    def __init__(self, **kwargs):
        widget = forms.PasswordInput(attrs={"autocomplete": "current-password"})
        super().__init__(**{"label": "your password", "strip": False, "widget": widget, **kwargs})


def check_password(user, typed):
    if not limits.allow("password check", user.pk, most=10, within=limits.HOUR):
        raise forms.ValidationError("Too many tries. Please wait an hour.")
    if not user.check_password(typed):
        raise forms.ValidationError("That isn't your password.")


class EmailChangeForm(forms.ModelForm):
    """For fixing a typing mistake. It asks for the password, because whoever owns the email can take the account."""

    password = PasswordField()

    class Meta:
        model = User
        fields = ["email"]
        labels = {"email": "new email address"}
        widgets = {"email": forms.EmailInput(attrs={"autocomplete": "email"})}
        error_messages = {"email": {"unique": "This email already has an account."}}

    def clean_email(self):
        return clean_email(self.cleaned_data["email"])

    def clean_password(self):
        check_password(self.instance, self.cleaned_data["password"])
        return ""


class NewPasswordForm(PasswordChangeForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["old_password"].label = "Your password now"
        self.fields["new_password1"].label = "New password"
        self.fields["new_password1"].help_text = "At least 8 characters, and not only numbers."
        self.fields["new_password2"].label = "Type the new password again"
        self.fields["new_password2"].help_text = ""

    def clean_old_password(self):
        check_password(self.user, self.cleaned_data["old_password"])
        return self.cleaned_data["old_password"]


class DeleteAccountForm(forms.Form):
    password = PasswordField()

    def __init__(self, user, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.user = user

    def clean_password(self):
        check_password(self.user, self.cleaned_data["password"])
        return ""
