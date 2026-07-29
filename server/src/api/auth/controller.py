from fastapi import HTTPException, Request
from src.api.auth.service import AuthService
from src.api.auth.model import LoginRequest, UserCreate

class AuthController:
    @staticmethod
    async def login(request: LoginRequest):
        try:
            return await AuthService.authenticate_user(request)
        except HTTPException:
            raise
        except Exception as e:
            import traceback
            traceback.print_exc()
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def logout():
        return {"message": "Logged out successfully"}

    @staticmethod
    async def get_me(user: dict):
        return {"user": {"id": str(user["id"]), "email": user["email"]}}

    @staticmethod
    async def create_user(user_data: UserCreate, request: Request):
        try:
            return await AuthService.create_user(user_data)
        except HTTPException:
            raise
        except Exception as e:
            import traceback
            traceback.print_exc()
            raise HTTPException(status_code=500, detail=str(e))
