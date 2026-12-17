FROM oven/bun:1 AS vert
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV PUB_HOSTNAME=convert.2hours.online \
    PUB_ENV=production \
    PUB_PLAUSIBLE_URL="" \
    PUB_VERTD_URL="" \
    PUB_DISABLE_ALL_EXTERNAL_REQUESTS=true \
    PUB_DISABLE_FAILURE_BLOCKS=false \
    PUB_DONATION_URL="" \
    PUB_STRIPE_KEY=""
RUN bun run build

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-venv ffmpeg libreoffice-writer fonts-liberation fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/conversion
COPY service/requirements.txt /opt/requirements.txt
RUN /opt/conversion/bin/pip install --no-cache-dir -r /opt/requirements.txt
WORKDIR /app
COPY . .
COPY --from=vert /app/build ./build
RUN tar --exclude='./build' --exclude='./source.tar.gz' -czf /app/source.tar.gz .
ENV BIND=0.0.0.0 PORT=4100 PYTHON_BIN=/opt/conversion/bin/python HOME=/tmp
USER node
EXPOSE 4100
CMD ["node", "service/server.mjs"]

