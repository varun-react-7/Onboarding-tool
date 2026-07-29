import os
import pytest
from jose import jwt

def test_health_check(client):
    """
    Test that the base health check endpoint is public and returns 200 OK
    with the expected structure.
    """
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "message": "Server is running"}

def test_whitelist_paths_bypass_auth(client):
    """
    Test that endpoints present in WHITELIST_PATHS bypass the global
    auth middleware and do not return 401 Unauthorized.
    """
    # 1. /docs endpoint
    response = client.get("/docs")
    assert response.status_code == 200

    # 2. /api/auth/login endpoint
    # Note: Sending an empty payload to the login endpoint should trigger validation
    # errors (422) or client errors (400) from route logic, but MUST NOT be blocked
    # with 401 Unauthorized by the global middleware.
    response = client.post("/api/auth/login", json={})
    assert response.status_code != 401

def test_protected_path_missing_token(client):
    """
    Test that access to protected endpoints is blocked with 401 Unauthorized
    when the Authorization header is missing.
    """
    response = client.get("/api/clients/")
    assert response.status_code == 401
    assert "Authentication required" in response.json()["detail"]

def test_protected_path_invalid_token(client):
    """
    Test that access to protected endpoints is blocked with 401 Unauthorized
    when an invalid or malformed Bearer token is provided.
    """
    response = client.get("/api/clients/", headers={"Authorization": "Bearer invalid_jwt_token_payload"})
    assert response.status_code == 401
    assert "Invalid or expired token" in response.json()["detail"]

def test_protected_path_valid_token(client):
    """
    Test that providing a validly signed Bearer token successfully bypasses
    the global auth middleware.
    """
    # Sign a valid mock payload with the configured test secret
    test_secret = os.environ.get("JWT_SECRET")
    token = jwt.encode({"sub": "test@syntrix.com", "roles": ["Admin"]}, test_secret, algorithm="HS256")

    response = client.get("/api/clients/", headers={"Authorization": f"Bearer {token}"})
    
    # Since the auth middleware has been successfully bypassed, the request proceeds
    # to the router. Because the DB queries are mocked to return empty results,
    # the router should return a 200 OK list, but definitely NOT 401 Unauthorized.
    assert response.status_code == 200
    assert isinstance(response.json(), list)
