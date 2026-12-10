# ---------------------------------------------------------------------------
# Image frontend : build Vite puis service statique via nginx non-root.
# On utilise nginx-unprivileged (port 8080) pour respecter "non-root".
# ---------------------------------------------------------------------------

# --- Étape 1 : build de l'application React ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- Étape 2 : serveur statique ---
FROM nginxinc/nginx-unprivileged:alpine AS runtime
# Configuration SPA + proxy /api (voir frontend/nginx.conf).
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

# L'image nginx-unprivileged écoute déjà sur 8080 avec un utilisateur non-root.
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
