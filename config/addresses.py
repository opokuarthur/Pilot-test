def full_address(address):
    """
    Add https:// if it was left out, and drop any slash at the end.

    Without https://, WhatsApp and other apps show our links as plain text that nobody can tap.
    """
    address = address.strip().rstrip("/")
    return address if not address or "://" in address else f"https://{address}"
