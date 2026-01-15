FROM python:3.11-slim

WORKDIR /app
COPY server.py /app/

RUN pip install mcp

EXPOSE 8000

CMD ["python", "server.py"]
