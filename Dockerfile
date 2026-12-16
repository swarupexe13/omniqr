# OmniQR self-hosted image: builds the web app and serves it statically.
#
# The app is fully local-first — the container serves static files only and
# has no backend, database, or network egress requirements at runtime.
#
# Build:  docker build -t omniqr .
# Run:    docker run -p 8080:80 omniqr
# Then open http://localhost:8080

# ---- Stage 1: build -------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app

# Install locked dependencies first for layer caching.
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/cli/package.json packages/cli/
RUN npm ci

# Copy sources and build the web app.
COPY apps/web apps/web
COPY packages/core packages/core
RUN npm run build -w @omniqr/web

# ---- Stage 2: serve --------------------------------------------------------
FROM nginx:1.27-alpine AS runtime

# Single-page app: serve index.html for unknown paths, cache hashed assets.
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

# The app never calls a server; block everything except static files.
EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1