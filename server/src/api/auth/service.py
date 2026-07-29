import os
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from jose import JWTError, jwt
from passlib.context import CryptContext
from src.database.db import insert_record, query_one, get_record_by_id, get_pool
from fastapi import HTTPException, Request
from dotenv import load_dotenv

# Ensure environment variables are loaded
load_dotenv()

# Auth configuration
SECRET_KEY = os.getenv("JWT_SECRET")
if not SECRET_KEY:
    raise ValueError("JWT_SECRET environment variable is missing. It must be set for the application to start.")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 150  # 2.5 hours

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

class AuthService:
    @staticmethod
    def verify_password(plain_password: str, hashed_password: str) -> bool:
        return pwd_context.verify(plain_password, hashed_password)

    @staticmethod
    def get_password_hash(password: str) -> str:
        return pwd_context.hash(password)

    @staticmethod
    def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
        to_encode = data.copy()
        if expires_delta:
            expire = datetime.utcnow() + expires_delta
        else:
            expire = datetime.utcnow() + timedelta(minutes=15)
        to_encode.update({"exp": expire})
        encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
        return encoded_jwt

    @staticmethod
    async def authenticate_user(login_data: Any) -> dict:
        user = await query_one("SELECT * FROM users WHERE email = $1", login_data.email)
        if not user or not AuthService.verify_password(login_data.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Incorrect email or password")
        
        access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
        access_token = AuthService.create_access_token(
            data={"sub": str(user["id"])}, expires_delta=access_token_expires
        )
        
        return {
            "session": {
                "access_token": access_token,
                "token_type": "bearer",
                "user": {
                    "id": str(user["id"]),
                    "email": user["email"]
                }
            },
            "user": {
                "id": str(user["id"]),
                "email": user["email"]
            }
        }

    @staticmethod
    async def get_current_user(request: Request) -> dict:
        auth_header = request.headers.get("Authorization")
        if not auth_header or not auth_header.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Missing or invalid token")
        
        token = auth_header.split(" ")[1]
        try:
            payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
            user_id: str = payload.get("sub")
            if user_id is None:
                raise HTTPException(status_code=401, detail="Invalid token")
        except JWTError:
            raise HTTPException(status_code=401, detail="Invalid token")
        
        user = await get_record_by_id("users", user_id)
        if user is None:
            raise HTTPException(status_code=401, detail="User not found")
        
        return user

    @staticmethod
    async def create_user(user_data: Any) -> dict:
        existing_user = await query_one("SELECT * FROM users WHERE email = $1", user_data.email)
        if existing_user:
            raise HTTPException(status_code=400, detail="User already exists")
        
        hashed_password = AuthService.get_password_hash(user_data.password)
        new_user = await insert_record("users", {
            "email": user_data.email,
            "password_hash": hashed_password
        })
        
        if user_data.role_id:
            pool = await get_pool()
            async with pool.acquire() as conn:
                await conn.execute("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", 
                                  new_user["id"], user_data.role_id)
        
        return {"user": {"id": str(new_user["id"]), "email": new_user["email"]}, "status": "success"}
