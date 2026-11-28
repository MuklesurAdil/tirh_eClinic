FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci
COPY . .
ENV DATABASE_URL=postgresql://eclinic:eclinic@postgres:5432/eclinic
RUN npm run build -w @eclinic/shared && npm run build -w @eclinic/api

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=development
COPY --from=build /app /app
WORKDIR /app/apps/api
EXPOSE 3001
# Migrate, optionally seed demo accounts once, then start. Render sets PORT.
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_ON_BOOT\" = \"true\" ]; then SEED_ALLOW=true npm run seed; fi && node dist/main.js"]
