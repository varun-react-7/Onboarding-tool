from pydantic import BaseModel

class SystemPromptUpdate(BaseModel):
    prompt: str
