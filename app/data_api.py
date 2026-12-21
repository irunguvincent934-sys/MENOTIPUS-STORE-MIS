"""JSON document API used by the web client (clients/web).

It speaks the json-server dialect the client was built against, so the React
code works unchanged against Flask:

    GET    /data/<collection>?field=value&_sort=field&_order=desc&_limit=n
    GET    /data/<collection>/<id>
    POST   /data/<collection>             assigns the next numeric id
    PUT    /data/<collection>/<id>        replace
    PATCH  /data/<collection>/<id>        merge
    DELETE /data/<collection>/<id>
    GET | PUT | PATCH /data/businessSettings   (a single object)
    POST   /data/auth/login               -> {access_token, user}

User passwords and PINs are stored as bcrypt hashes and never returned.
Set DATA_API_REQUIRE_AUTH=true to require a JWT on every request.
"""

import json
from pathlib import Path

from flask import Blueprint, abort, current_app, jsonify, request
from flask_jwt_extended import create_access_token, verify_jwt_in_request

from app import bcrypt, db
from app.models import Record

data_bp = Blueprint("data", __name__)

COLLECTIONS = {
    "auditLog",
    "bundles",
    "cashierShifts",
    "customers",
    "expenses",
    "layaway",
    "products",
    "purchaseOrders",
    "sales",
    "stockAdjustments",
    "stockTransfers",
    "storePriceOverrides",
    "stores",
    "subscriptionPlans",
    "subscriptions",
    "suppliers",
    "supportTickets",
    "users",
}
SINGLETONS = {"businessSettings"}
SECRET_FIELDS = ("password", "pin")  # users only
SEED_FILE = Path(__file__).resolve().parent.parent / "clients" / "web" / "db.json"


@data_bp.before_request
def _require_auth():
    if request.endpoint != "data.login" and current_app.config.get(
        "DATA_API_REQUIRE_AUTH"
    ):
        verify_jwt_in_request()


@data_bp.errorhandler(404)
def _not_found(_error):
    return jsonify({}), 404


def _check_collection(name):
    if name not in COLLECTIONS:
        abort(404)


def _body():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        abort(400)
    return body


def _public(collection, doc):
    if collection == "users":
        return {k: v for k, v in doc.items() if k not in SECRET_FIELDS}
    return doc


def _hash_secrets(collection, doc, existing=None):
    """Hash user secrets in doc; keep existing hashes the client didn't send."""
    if collection != "users":
        return doc
    doc = dict(doc)
    for field in SECRET_FIELDS:
        if doc.get(field):
            doc[field] = bcrypt.generate_password_hash(str(doc[field])).decode("utf-8")
        elif existing and existing.get(field):
            doc[field] = existing[field]
        else:
            doc.pop(field, None)
    return doc


def _as_text(value):
    """Render a value the way JavaScript's String() would, for query matching."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if value is None:
        return "null"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def _record(collection, rid):
    _check_collection(collection)
    rec = Record.query.filter_by(collection=collection, rid=rid).first()
    if rec is None:
        abort(404)
    return rec


@data_bp.route("/<collection>", methods=["GET"])
def list_documents(collection):
    if collection in SINGLETONS:
        rec = Record.query.filter_by(collection=collection, rid="").first()
        return jsonify(rec.data if rec else {})
    _check_collection(collection)

    docs = [
        r.data
        for r in Record.query.filter_by(collection=collection).order_by(Record.pk)
    ]
    filters = {
        k: request.args.getlist(k) for k in request.args if not k.startswith("_")
    }
    docs = [
        d
        for d in docs
        if all(_as_text(d.get(k)) in values for k, values in filters.items())
    ]

    field = request.args.get("_sort")
    if field:
        present = [d for d in docs if d.get(field) is not None]
        missing = [d for d in docs if d.get(field) is None]
        present.sort(
            key=lambda d: (isinstance(d[field], str), d[field]),
            reverse=request.args.get("_order", "asc").lower() == "desc",
        )
        docs = present + missing

    limit = request.args.get("_limit", type=int)
    if limit is not None:
        docs = docs[:limit]

    return jsonify([_public(collection, d) for d in docs])


@data_bp.route("/<collection>", methods=["POST"])
def create_document(collection):
    _check_collection(collection)
    doc = _hash_secrets(collection, _body())
    if doc.get("id") is None:
        ids = [r.data.get("id") for r in Record.query.filter_by(collection=collection)]
        doc["id"] = max((i for i in ids if isinstance(i, int)), default=0) + 1
    rid = str(doc["id"])
    if Record.query.filter_by(collection=collection, rid=rid).first():
        return jsonify(error=f"{collection} {rid} already exists"), 409

    db.session.add(Record(collection=collection, rid=rid, data=doc))
    db.session.commit()
    return jsonify(_public(collection, doc)), 201


@data_bp.route("/<collection>", methods=["PUT", "PATCH"])
def update_singleton(collection):
    if collection not in SINGLETONS:
        abort(405)
    body = _body()
    rec = Record.query.filter_by(collection=collection, rid="").first()
    if rec is None:
        rec = Record(collection=collection, rid="", data={})
        db.session.add(rec)
    rec.data = body if request.method == "PUT" else {**rec.data, **body}
    db.session.commit()
    return jsonify(rec.data)


@data_bp.route("/<collection>/<rid>", methods=["GET"])
def get_document(collection, rid):
    return jsonify(_public(collection, _record(collection, rid).data))


@data_bp.route("/<collection>/<rid>", methods=["PUT", "PATCH"])
def update_document(collection, rid):
    rec = _record(collection, rid)
    if request.method == "PUT":
        doc = _hash_secrets(collection, _body(), existing=rec.data)
    else:
        doc = {**rec.data, **_hash_secrets(collection, _body())}
    doc["id"] = rec.data["id"]
    rec.data = doc  # reassign so SQLAlchemy sees the change
    db.session.commit()
    return jsonify(_public(collection, doc))


@data_bp.route("/<collection>/<rid>", methods=["DELETE"])
def delete_document(collection, rid):
    db.session.delete(_record(collection, rid))
    db.session.commit()
    return jsonify({})


@data_bp.route("/auth/login", methods=["POST"], endpoint="login")
def login():
    body = request.get_json(silent=True) or {}
    login_id = str(body.get("username", "")).strip()
    password = str(body.get("password", ""))

    for rec in Record.query.filter_by(collection="users"):
        user = rec.data
        if login_id and login_id in (user.get("username"), user.get("email")):
            if (
                user.get("status") == "active"
                and user.get("password")
                and bcrypt.check_password_hash(user["password"], password)
            ):
                token = create_access_token(
                    identity=str(user["id"]),
                    additional_claims={"role": user.get("role")},
                )
                return jsonify(access_token=token, user=_public("users", user))
            break
    return jsonify(error="Invalid credentials or account not active"), 401


def seed_from_file(path=SEED_FILE):
    """Load the client's db.json into an empty records table. Returns docs added."""
    if Record.query.first():
        return 0
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    added = 0
    for name, value in data.items():
        if name in SINGLETONS:
            db.session.add(Record(collection=name, rid="", data=value))
            added += 1
        elif name in COLLECTIONS:
            for doc in value:
                doc = _hash_secrets(name, doc)
                db.session.add(Record(collection=name, rid=str(doc["id"]), data=doc))
                added += 1
    db.session.commit()
    return added
