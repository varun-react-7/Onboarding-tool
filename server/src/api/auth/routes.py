from fastapi import APIRouter, Request, Depends
from src.api.auth.model import LoginRequest, UserCreate
from src.api.auth.controller import AuthController
from src.api.auth.service import AuthService

router = APIRouter()

# /login is intentionally public — it is the authentication entry point
@router.post("/login")
async def login(request: LoginRequest):
    return await AuthController.login(request)

# /logout requires a valid token so stale/stolen tokens can be properly tracked
@router.post("/logout")
async def logout(user: dict = Depends(AuthService.get_current_user)):
    return await AuthController.logout()

@router.get("/me")
async def get_me(user: dict = Depends(AuthService.get_current_user)):
    return await AuthController.get_me(user)

# /users (create user) requires an admin token — open registration is a security hole
@router.post("/users")
async def create_user(user_data: UserCreate, request: Request, user: dict = Depends(AuthService.get_current_user)):
    return await AuthController.create_user(user_data, request)
