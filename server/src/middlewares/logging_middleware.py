import time
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from src.utils.observability import log_api_call

class LoggingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        start_time = time.perf_counter()
        
        # Capture client IP
        client_ip = request.client.host if request.client else "unknown"
        
        error_msg = None
        status_code = 500
        
        try:
            response = await call_next(request)
            status_code = response.status_code
            return response
        except Exception as e:
            error_msg = str(e)
            raise e
        finally:
            path = request.url.path
            # Log all API endpoints
            if path.startswith("/api"):
                latency_ms = (time.perf_counter() - start_time) * 1000
                log_api_call(
                    method=request.method,
                    path=path,
                    status_code=status_code,
                    latency_ms=round(latency_ms, 2),
                    client_ip=client_ip,
                    error_message=error_msg
                )
