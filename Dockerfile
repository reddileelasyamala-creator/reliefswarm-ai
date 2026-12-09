# Stage 1: Build React frontend
FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/

RUN npm install

COPY client ./client

RUN npm --workspace=client run build

# Stage 2: Production runtime (Express serving API + static React build)
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package*.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/

RUN npm install --omit=dev --workspace=server

COPY server ./server
COPY --from=builder /app/client/dist ./client/dist

RUN chown -R node:node /app
USER node

EXPOSE 8080

CMD ["node", "server/src/index.js"]
