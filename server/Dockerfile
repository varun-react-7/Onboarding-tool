FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    build-essential \
    libpq-dev \
    libreoffice \
    libfreetype6-dev \
    fonts-liberation \
    poppler-utils \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Create uploads and contracts directories
RUN mkdir -p /app/uploads /contracts

# Set contract storage path
ENV CONTRACTS_PATH=/contracts

COPY . .

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
