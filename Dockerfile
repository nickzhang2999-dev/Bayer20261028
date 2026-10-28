FROM python:3.13-slim
WORKDIR /app
COPY app/ app/
COPY public/ public/
COPY seed/ seed/
RUN useradd --uid 10001 --create-home workbench && mkdir /data && chown workbench:workbench /data
USER 10001
ENV PORT=8080 DATA_DIR=/data PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python", "app/server.py"]
