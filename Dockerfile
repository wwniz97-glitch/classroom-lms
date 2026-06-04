FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CLASSROOM_HOST=0.0.0.0 \
    CLASSROOM_STORE_PATH=/app/school-app/data/store.json

WORKDIR /app

COPY school-app ./school-app
COPY index.html miniapp.html ./
COPY assets ./assets

RUN mkdir -p /app/school-app/data /var/data

EXPOSE 10000

CMD ["python", "school-app/server.py"]
