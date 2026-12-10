# ---------------------------------------------------------------------------
# Image backend : multi-stage + utilisateur non-root + HEALTHCHECK.
# Node 22 (>=22.12) est requis : le code mélange require() (index.js) et
# modules ESM (db/, services/). La détection de module et require(ESM) sont
# activées par défaut à partir de Node 22.12 — Node 20 casserait au démarrage.
# ---------------------------------------------------------------------------

# --- Étape 1 : dépendances de production uniquement ---
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# npm ci garantit une installation reproductible depuis le lockfile.
RUN npm ci --omit=dev

# --- Étape 2 : image d'exécution minimale ---
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# On réutilise l'utilisateur "node" (UID 1000) déjà présent dans l'image.
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node index.js migrate.js drizzle.config.js ./
COPY --chown=node:node db ./db
COPY --chown=node:node services ./services

USER node
EXPOSE 3001

# wget (busybox) est présent dans l'image alpine.
HEALTHCHECK --interval=15s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3001/healthz || exit 1

CMD ["node", "index.js"]
