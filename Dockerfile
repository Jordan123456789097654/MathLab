FROM node:20-slim

WORKDIR /app

# Install server and web dependencies first so this layer caches well.
COPY package.json package-lock.json ./
COPY web/package.json web/package-lock.json ./web/
RUN npm ci && npm --prefix web ci

# Build the React client into public/, then drop the build-only packages.
COPY . .
RUN npm run build \
 && rm -rf web/node_modules \
 && npm prune --omit=dev

ENV NODE_ENV=production
# Railway sets PORT itself. Listen on all interfaces, and keep accounts and uploads on the volume.
ENV HOST=0.0.0.0
ENV PORT=8080
EXPOSE 8080
ENV DATA_DIR=/app/data

CMD ["npm", "start"]
