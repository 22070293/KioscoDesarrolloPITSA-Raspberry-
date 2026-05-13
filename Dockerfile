FROM node:20-bullseye-slim AS builder
WORKDIR /app

# Install build tools (needed for better-sqlite3 on ARM)
RUN apt-get update && apt-get install -y python3 make g++ ca-certificates --no-install-recommends && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
COPY tsconfig.json ./
COPY vite.config.ts ./
COPY svelte.config.js ./
COPY ./src ./src

RUN npm install --prefer-offline --no-audit

# Build frontend
RUN npm run build:frontend

# Verify build was created
RUN if [ ! -d ./build ]; then echo "ERROR: build/ not created!" && exit 1; fi

FROM node:20-bullseye-slim
WORKDIR /app

# Install runtime dependencies and necessary tools
RUN apt-get update && apt-get install -y ca-certificates --no-install-recommends && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/build ./build
COPY --from=builder /app/src ./src
COPY package.json ./package.json

ENV NODE_ENV=production

EXPOSE 3000

CMD ["sh", "-c", "npm run server:prod"]