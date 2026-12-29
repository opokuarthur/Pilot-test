import secrets


def make_token():
    """A long random code for private links. Nobody can guess another customer's page."""
    return secrets.token_urlsafe(16)
