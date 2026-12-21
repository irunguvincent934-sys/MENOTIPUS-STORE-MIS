"""
Integration Tests for Stores and Suppliers API
"""


class TestStores:
    """Test store endpoints."""

    def test_list_stores(self, authenticated_client, sample_store):
        response = authenticated_client.get("/api/stores?status=active")

        assert response.status_code == 200
        data = response.get_json()
        assert data["count"] == 1
        assert data["stores"][0]["code"] == "TEST-001"

    def test_create_store(self, authenticated_client):
        response = authenticated_client.post(
            "/api/stores",
            json={
                "name": "Branch Two",
                "code": "BR-002",
                "address": "Moi Avenue",
            },
        )

        assert response.status_code == 201
        assert response.get_json()["store"]["name"] == "Branch Two"

    def test_create_store_missing_name(self, authenticated_client):
        response = authenticated_client.post("/api/stores", json={"code": "X"})
        assert response.status_code == 400

    def test_create_store_duplicate_code(self, authenticated_client, sample_store):
        response = authenticated_client.post(
            "/api/stores", json={"name": "Dup", "code": "TEST-001"}
        )
        assert response.status_code == 409

    def test_get_store(self, authenticated_client, sample_store):
        response = authenticated_client.get(f"/api/stores/{sample_store}")

        assert response.status_code == 200
        assert response.get_json()["store"]["id"] == sample_store

    def test_update_store(self, authenticated_client, sample_store):
        response = authenticated_client.put(
            f"/api/stores/{sample_store}",
            json={
                "name": "Renamed Store",
                "code": "NEW-001",
                "address": "1 New Road",
                "phone": "555-0199",
                "email": "new@store.com",
                "status": "active",
            },
        )

        assert response.status_code == 200
        store = response.get_json()["store"]
        assert store["name"] == "Renamed Store"
        assert store["code"] == "NEW-001"

    def test_update_store_duplicate_code(self, authenticated_client, sample_store):
        authenticated_client.post(
            "/api/stores", json={"name": "Other", "code": "OTHER-1"}
        )
        response = authenticated_client.put(
            f"/api/stores/{sample_store}", json={"code": "OTHER-1"}
        )
        assert response.status_code == 409

    def test_delete_store_is_soft(self, authenticated_client, sample_store):
        response = authenticated_client.delete(f"/api/stores/{sample_store}")
        assert response.status_code == 200

        store = authenticated_client.get(f"/api/stores/{sample_store}").get_json()[
            "store"
        ]
        assert store["status"] == "inactive"

    def test_missing_store_returns_404(self, authenticated_client):
        assert authenticated_client.get("/api/stores/99999").status_code == 404
        assert authenticated_client.put("/api/stores/99999", json={}).status_code == 404
        assert authenticated_client.delete("/api/stores/99999").status_code == 404


class TestSuppliers:
    """Test supplier endpoints."""

    def test_list_and_search_suppliers(self, authenticated_client, sample_supplier):
        response = authenticated_client.get(
            "/api/suppliers?status=active&search=supplier@test"
        )

        assert response.status_code == 200
        data = response.get_json()
        assert data["count"] == 1
        assert data["suppliers"][0]["name"] == "Test Supplier"

    def test_create_supplier(self, authenticated_client):
        response = authenticated_client.post(
            "/api/suppliers",
            json={
                "name": "Fresh Farms",
                "email": "sales@freshfarms.co.ke",
                "contact_person": "Achieng",
            },
        )

        assert response.status_code == 201
        assert response.get_json()["supplier"]["contact_person"] == "Achieng"

    def test_create_supplier_validation(self, authenticated_client, sample_supplier):
        assert authenticated_client.post("/api/suppliers", json={}).status_code == 400
        duplicate = authenticated_client.post(
            "/api/suppliers",
            json={
                "name": "Dup",
                "email": "supplier@test.com",
            },
        )
        assert duplicate.status_code == 409

    def test_get_update_delete_supplier(self, authenticated_client, sample_supplier):
        url = f"/api/suppliers/{sample_supplier}"
        assert (
            authenticated_client.get(url).get_json()["supplier"]["id"]
            == sample_supplier
        )

        response = authenticated_client.put(
            url,
            json={
                "name": "Renamed Supplier",
                "email": "new@supplier.com",
                "phone": "555-0300",
                "address": "9 Depot Lane",
                "contact_person": "Otieno",
                "status": "active",
            },
        )
        assert response.status_code == 200
        assert response.get_json()["supplier"]["email"] == "new@supplier.com"

        assert authenticated_client.delete(url).status_code == 200
        assert (
            authenticated_client.get(url).get_json()["supplier"]["status"] == "inactive"
        )

    def test_update_supplier_duplicate_email(
        self, authenticated_client, sample_supplier
    ):
        authenticated_client.post(
            "/api/suppliers", json={"name": "Other", "email": "other@s.com"}
        )
        response = authenticated_client.put(
            f"/api/suppliers/{sample_supplier}", json={"email": "other@s.com"}
        )
        assert response.status_code == 409

    def test_missing_supplier_returns_404(self, authenticated_client):
        assert authenticated_client.get("/api/suppliers/99999").status_code == 404
        assert (
            authenticated_client.put("/api/suppliers/99999", json={}).status_code == 404
        )
        assert authenticated_client.delete("/api/suppliers/99999").status_code == 404


class TestDashboard:
    """Test dashboard and analytics endpoints."""

    def test_dashboard_reflects_sales(
        self, authenticated_client, sample_product, sample_store
    ):
        sale = authenticated_client.post(
            "/api/sales",
            json={
                "items": [
                    {"product_id": sample_product, "quantity": 3, "unit_price": 19.99}
                ],
                "payment_method": "cash",
                "store_id": sample_store,
            },
        )
        assert sale.status_code == 201

        response = authenticated_client.get("/api/dashboard")

        assert response.status_code == 200
        data = response.get_json()
        assert data["statistics"]["total_products"] == 1
        assert data["statistics"]["total_sales"] > 0
        assert len(data["recent_sales"]) == 1

    def test_analytics(self, authenticated_client, sample_product):
        authenticated_client.post(
            "/api/sales",
            json={
                "items": [
                    {"product_id": sample_product, "quantity": 2, "unit_price": 19.99}
                ],
                "payment_method": "cash",
            },
        )

        response = authenticated_client.get("/api/analytics")

        assert response.status_code == 200
        data = response.get_json()
        assert data["top_products"][0]["total_sold"] == 2
        assert data["category_performance"][0]["category"] == "Test Category"
