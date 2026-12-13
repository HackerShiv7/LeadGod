FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN mkdir -p data && npm run build
ENV NODE_ENV=production DATABASE_URL=file:/data/leadpilot.db
VOLUME /data
EXPOSE 3000
# web by default; the worker service overrides the command
CMD ["sh", "-c", "npx tsx scripts/migrate.ts && npm start"]
