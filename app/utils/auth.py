"""Authentication helpers."""

from flask_jwt_extended import get_jwt_identity


def current_user_id():
    """Return the authenticated user's id as an int.

    Tokens carry the user id as a string subject (required by PyJWT >= 2.10).
    """
    identity = get_jwt_identity()
    if isinstance(identity, dict):  # tokens issued before the string-subject change
        identity = identity.get("id")
    return int(identity) if identity is not None else None
