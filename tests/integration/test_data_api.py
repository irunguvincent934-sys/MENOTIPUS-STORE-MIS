"""
Integration Tests for the web client's document API (/data)
"""

import json

from app.data_api import SEED_FILE, seed_from_file
from app.models import Record


def _post(client, path, body):
    return client.post(f"/data{path}", json=body)


class TestCollections:
    """json-server compatible CRUD."""

    def test_crud_round_trip(self, client):
        created = _post(client, "/expenses", {"description": "Rent", "amount": 500})
        assert created.status_code == 201
        expense = created.get_json()
        assert expense["id"] == 1

        assert _post(client, "/expenses", {"amount": 1}).get_json()["id"] == 2
        assert client.get("/data/expenses/1").get_json()["description"] == "Rent"

        patched = client.patch("/data/expenses/1", json={"amount": 650})
        assert patched.get_json() == {"id": 1, "description": "Rent", "amount": 650}

        replaced = client.put(
            "/data/expenses/1", json={"description": "Power", "id": 99}
        )
        assert replaced.get_json() == {"id": 1, "description": "Power"}

        assert client.delete("/data/expenses/1").status_code == 200
        assert client.get("/data/expenses/1").status_code == 404
        assert [e["id"] for e in client.get("/data/expenses").get_json()] == [2]

    def test_filter_sort_limit(self, client):
        for i, (store, total) in enumerate([(1, 30), (2, 10), (1, 20), (1, None)]):
            _post(client, "/sales", {"storeId": store, "total": total, "n": i})

        same_store = client.get("/data/sales?storeId=1").get_json()
        assert [s["n"] for s in same_store] == [0, 2, 3]

        newest_first = client.get("/data/sales?_sort=total&_order=desc&_limit=3")
        assert [s["total"] for s in newest_first.get_json()] == [30, 20, 10]

    def test_filter_matches_booleans_like_javascript(self, client):
        _post(client, "/products", {"name": "A", "active": True})
        _post(client, "/products", {"name": "B", "active": False})
        result = client.get("/data/products?active=true").get_json()
        assert [p["name"] for p in result] == ["A"]

    def test_client_supplied_id(self, client):
        assert _post(client, "/subscriptionPlans", {"id": "pro"}).status_code == 201
        assert client.get("/data/subscriptionPlans/pro").status_code == 200
        assert _post(client, "/subscriptionPlans", {"id": "pro"}).status_code == 409

    def test_unknown_collection_and_bad_body(self, client):
        assert client.get("/data/secrets").status_code == 404
        assert _post(client, "/secrets", {}).status_code == 404
        assert client.post("/data/expenses", json=[1, 2]).status_code == 400

    def test_business_settings_is_a_single_object(self, client):
        assert client.get("/data/businessSettings").get_json() == {}
        client.patch("/data/businessSettings", json={"currency": "KES"})
        client.patch("/data/businessSettings", json={"taxRate": 16})
        settings = client.get("/data/businessSettings").get_json()
        assert settings == {"currency": "KES", "taxRate": 16}
        assert client.post("/data/businessSettings", json={}).status_code == 404


class TestUsersAndLogin:
    """User secrets are hashed, never returned, and checked on login."""

    def _create_user(self, client, **extra):
        user = {
            "username": "jane",
            "email": "jane@store.com",
            "password": "secret1",
            "pin": "1234",
            "role": "cashier",
            "status": "active",
            **extra,
        }
        return _post(client, "/users", user).get_json()

    def test_secrets_are_hashed_and_hidden(self, client):
        user = self._create_user(client)
        assert "password" not in user and "pin" not in user
        assert "password" not in client.get("/data/users").get_json()[0]

        stored = Record.query.filter_by(collection="users").one().data
        assert stored["password"].startswith("$2") and stored["pin"].startswith("$2")

    def test_login(self, client):
        self._create_user(client)
        response = _post(
            client, "/auth/login", {"username": "jane@store.com", "password": "secret1"}
        )
        assert response.status_code == 200
        data = response.get_json()
        assert data["access_token"]
        assert data["user"]["username"] == "jane" and "password" not in data["user"]

    def test_login_rejects_bad_password_and_inactive_user(self, client):
        user = self._create_user(client)
        assert (
            _post(
                client, "/auth/login", {"username": "jane", "password": "nope"}
            ).status_code
            == 401
        )

        client.patch(f"/data/users/{user['id']}", json={"status": "inactive"})
        assert (
            _post(
                client, "/auth/login", {"username": "jane", "password": "secret1"}
            ).status_code
            == 401
        )

    def test_saving_a_fetched_user_keeps_the_password(self, client):
        user = self._create_user(client)
        fetched = client.get(f"/data/users/{user['id']}").get_json()
        client.put(f"/data/users/{user['id']}", json={**fetched, "name": "Jane D"})

        response = _post(
            client, "/auth/login", {"username": "jane", "password": "secret1"}
        )
        assert response.status_code == 200
        assert response.get_json()["user"]["name"] == "Jane D"

    def test_auth_can_be_required(self, app, client):
        self._create_user(client)
        app.config["DATA_API_REQUIRE_AUTH"] = True

        assert client.get("/data/expenses").status_code == 401
        token = _post(
            client, "/auth/login", {"username": "jane", "password": "secret1"}
        ).get_json()["access_token"]
        authed = client.get(
            "/data/expenses", headers={"Authorization": f"Bearer {token}"}
        )
        assert authed.status_code == 200


class TestSeed:
    """db.json is loaded once into an empty table."""

    def test_seed_from_client_db_json(self, app, tmp_path):
        seed = tmp_path / "db.json"
        seed.write_text(
            json.dumps(
                {
                    "users": [
                        {
                            "id": 1,
                            "username": "a",
                            "password": "pw123",
                            "status": "active",
                        }
                    ],
                    "expenses": [{"id": 7, "amount": 5}],
                    "businessSettings": {"currency": "USD"},
                    "notACollection": [{"id": 1}],
                }
            )
        )
        assert seed_from_file(seed) == 3
        assert seed_from_file(seed) == 0  # already seeded

        client = app.test_client()
        assert client.get("/data/expenses/7").get_json() == {"id": 7, "amount": 5}
        assert client.get("/data/businessSettings").get_json() == {"currency": "USD"}
        login = client.post(
            "/data/auth/login", json={"username": "a", "password": "pw123"}
        )
        assert login.status_code == 200

    def test_real_seed_file_covers_every_collection(self):
        from app.data_api import COLLECTIONS, SINGLETONS

        data = json.loads(SEED_FILE.read_text())
        assert set(data) == COLLECTIONS | SINGLETONS
