from django.urls import path

from . import views

urlpatterns = [
    path("sales/", views.sales, name="sales"),
    path("customers/", views.customers, name="customers"),
    path("customers/<int:pk>/", views.customer_detail, name="customer_detail"),
    path("owing/", views.owing, name="owing"),
    path("orders/", views.orders, name="orders"),
    path("orders/download/", views.order_download, name="order_download"),
    path("orders/add/", views.order_add, name="order_add"),
    path("orders/add/other/", views.order_add_details, name="order_add_other"),
    path("orders/add/<int:pk>/", views.order_add_details, name="order_add_details"),
    path("orders/<int:number>/", views.order_detail, name="order_detail"),
    path("orders/<int:number>/move/", views.order_move, name="order_move"),
    path("orders/<int:number>/cancel/", views.order_cancel, name="order_cancel"),
    path("orders/<int:number>/return/", views.order_return, name="order_return"),
    path("orders/<int:number>/delete/", views.order_delete, name="order_delete"),
    path("orders/<int:number>/paid/", views.order_paid, name="order_paid"),
    path("orders/<int:number>/payment/", views.order_payment, name="order_payment"),
    path("orders/<int:number>/payment/remove/", views.order_payment_remove, name="order_payment_remove"),
    path("orders/<int:number>/credit/", views.order_credit, name="order_credit"),
]
