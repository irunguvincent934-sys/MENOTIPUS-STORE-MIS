"""API Resources initialization."""

from app.resources.auth import (
    UserListResource,
    UserLoginResource,
    UserPINResource,
    UserProfileResource,
    UserRegisterResource,
    UserResource,
)
from app.resources.dashboard import AnalyticsResource, DashboardResource
from app.resources.products import (
    ProductCategoriesResource,
    ProductListResource,
    ProductLowStockResource,
    ProductResource,
    ProductStockResource,
)
from app.resources.sales import (
    SaleListResource,
    SaleRefundResource,
    SaleResource,
    SaleStatsResource,
    SaleTodayResource,
)
from app.resources.stores import (
    StoreListResource,
    StoreResource,
    SupplierListResource,
    SupplierResource,
)

__all__ = [
    # Auth
    "UserRegisterResource",
    "UserLoginResource",
    "UserResource",
    "UserListResource",
    "UserPINResource",
    "UserProfileResource",
    # Products
    "ProductListResource",
    "ProductResource",
    "ProductStockResource",
    "ProductCategoriesResource",
    "ProductLowStockResource",
    # Sales
    "SaleListResource",
    "SaleResource",
    "SaleRefundResource",
    "SaleTodayResource",
    "SaleStatsResource",
    # Stores & Suppliers
    "StoreListResource",
    "StoreResource",
    "SupplierListResource",
    "SupplierResource",
    # Dashboard
    "DashboardResource",
    "AnalyticsResource",
]
