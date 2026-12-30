"""What we show about a shop's or an item's reviews."""

from django.db.models import Avg, Count


def rating(reviews, show=6):
    """The average, how many, and the newest few. None when there are no reviews yet."""
    reviews = reviews.filter(is_hidden=False)
    sums = reviews.aggregate(average=Avg("stars"), count=Count("pk"))
    if not sums["count"]:
        return None
    return {**sums, "newest": reviews.select_related("order", "item")[:show]}
