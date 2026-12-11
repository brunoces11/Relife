FROM python:3.14.7-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    RELIFE_DATABASE_PATH=/data/graph/relife.rl \
    RELIFE_ATTACHMENTS_PATH=/data/attachments RELATE_DURABILITY_MODE=full
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin relife \
    && mkdir -p /data/graph /data/attachments /backups \
    && chown -R 10001:10001 /data /backups
COPY . .
RUN test -f interaction_v104.css && test -f interaction_v104.js && test -f interaction_v105.js \
    && test -f datasets/supply-requests-demo.json && test -f landing3/index_v15.html \
    && test -f landing3/middle-network-v15.svg && test -f assets/img_mapa_relife.jpg
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
