from django.contrib.auth import login
from django.shortcuts import redirect, render
from django.views.decorators.csrf import csrf_exempt

from .forms import SignUpForm


def signup(request):
    if request.user.is_authenticated:
        return redirect("dashboard")
    form = SignUpForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        login(request, form.save())
        return redirect("store_create")
    return render(request, "accounts/signup.html", {"form": form})


@csrf_exempt  # The front page of the customer site sends people here too. This only shows a form and saves nothing.
def start(request):
    """The sign up page, with the email typed on the front page already filled in."""
    if request.method != "POST" or request.user.is_authenticated:
        return redirect("signup")
    form = SignUpForm(initial={"email": request.POST.get("email", "")[:254]})
    return render(request, "accounts/signup.html", {"form": form})
