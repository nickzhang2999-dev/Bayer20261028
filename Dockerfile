FROM python:3.13-slim
WORKDIR /runtime
# Public runtime image: copy only generic server and login UI, never business files.
COPY app/ /runtime/
RUN useradd --uid 10001 --create-home workbench && mkdir /data /workspace && chown workbench:workbench /data
USER 10001
ENV PORT=8080 APP_ROOT=/workspace DATA_DIR=/data PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python", "/runtime/server.py"]
