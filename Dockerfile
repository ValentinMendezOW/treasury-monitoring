FROM python:3.12-slim

WORKDIR /app
COPY pyproject.toml README.md /app/
COPY src /app/src
COPY config /app/config
COPY knowledge_base /app/knowledge_base
COPY data /app/data

RUN pip install --no-cache-dir .

EXPOSE 8000
CMD ["uvicorn", "src.api.main:app", "--host", "0.0.0.0", "--port", "8000"]
