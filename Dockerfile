# syntax=docker/dockerfile:1
# Multi-stage build for the Node.js Ticket API
# (Praveen Saxena's nodejs-ticket-api: Node 20+, Express 4, JSON-file store)

# ---- Stage 1: install production dependencies ----
FROM node:20-alpine AS deps
# Build-time only: proxy + TLS settings for sandboxes whose egress goes
# through an intercepting proxy. Values are NOT persisted into the image
# (ARGs, never ENV). CI on GitHub runners needs none of these.
ARG http_proxy
ARG https_proxy
ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG npm_config_strict_ssl
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- Stage 2: production runtime ----
FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Copy only what the app needs to run (tests stay out of the image)
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY data ./data

# The app writes to data/tickets.json at runtime; /app/data must stay writable.
# In Kubernetes this is satisfied by an emptyDir volume (see k8s/deployment.yaml).
# COPY creates root-owned files, so hand the tree to `node` before dropping
# privileges — otherwise POST /tickets fails with EACCES at runtime.
RUN chown -R node:node /app
# Run as the non-root `node` user that ships in the official image (uid 1000).
USER node

EXPOSE 3000

# The app already ships GET /health -> {"status":"ok",...} (see src/app.js)
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
