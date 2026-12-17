FROM node:22-slim
WORKDIR /app
# Scrapling sidecar (Python, plain HTTP fetching, no browser). Runs as its own compose service from this same image.
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/scraper && /opt/scraper/bin/pip install --no-cache-dir "scrapling[fetchers]" duckdb
COPY package*.json ./
RUN npm ci
COPY . .
# The webpack cache is only for faster rebuilds; in the image it is dead weight on a small server disk.
RUN mkdir -p data && npm run build && rm -rf .next/cache
ENV NODE_ENV=production DATABASE_URL=file:/data/leadpilot.db
VOLUME /data
EXPOSE 3000
# web by default; the worker service overrides the command
CMD ["sh", "-c", "npx tsx scripts/migrate.ts && npm start"]
