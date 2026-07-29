import os
import base64
import hashlib
from cryptography.fernet import Fernet
from dotenv import load_dotenv

# Ensure environment variables are loaded
load_dotenv()

JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET:
    raise ValueError("JWT_SECRET environment variable is missing. It must be set for the application to start.")

# Derive a 32-byte Fernet key from JWT_SECRET using SHA256 and base64 encoding
key_hash = hashlib.sha256(JWT_SECRET.encode("utf-8")).digest()
fernet_key = base64.urlsafe_b64encode(key_hash)
cipher = Fernet(fernet_key)

def encrypt_api_key(api_key: str) -> str:
    """Encrypts an API key using AES-256 via Fernet."""
    if not api_key:
        return ""
    api_key = api_key.strip()
    # Ensure it's not already encrypted (to avoid double encryption)
    if is_encrypted(api_key):
        return api_key
    return cipher.encrypt(api_key.encode("utf-8")).decode("utf-8")

def decrypt_api_key(encrypted_api_key: str) -> str:
    """Decrypts an encrypted API key. Falls back to plaintext if decryption fails."""
    if not encrypted_api_key:
        return ""
    encrypted_api_key = encrypted_api_key.strip()
    try:
        return cipher.decrypt(encrypted_api_key.encode("utf-8")).decode("utf-8")
    except Exception:
        # Fallback for legacy plaintext keys or decryption failure
        return encrypted_api_key

def is_encrypted(api_key: str) -> bool:
    """Checks if a string is encrypted with Fernet."""
    if not api_key:
        return False
    try:
        # A Fernet token always starts with 'gAAAAA'
        if not api_key.startswith("gAAAAA"):
            return False
        # Try a test decryption to verify it's a valid Fernet token
        cipher.decrypt(api_key.encode("utf-8"))
        return True
    except Exception:
        return False

def mask_api_key(api_key: str) -> str:
    """Masks an API key for display (e.g. sk-****...xxxx)."""
    if not api_key:
        return ""
    # If the key is encrypted, decrypt it first to mask it correctly
    plain_key = decrypt_api_key(api_key)
    if len(plain_key) <= 8:
        return "****"
    if plain_key.startswith("sk-"):
        return f"sk-****...{plain_key[-4:]}"
    return f"****...{plain_key[-4:]}"
