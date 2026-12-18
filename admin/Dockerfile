# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:20-slim AS builder

WORKDIR /app

ARG VITE_API_BASE=""
ENV VITE_API_BASE=$VITE_API_BASE

COPY admin/package*.json ./admin/
RUN npm ci --prefix admin

COPY packages/shared-ui/src ./packages/shared-ui/src
COPY admin/index.html admin/tsconfig.json admin/vite.config.ts admin/tailwind.config.js admin/postcss.config.js ./admin/
COPY admin/public ./admin/public
COPY admin/src ./admin/src

RUN npm run build --prefix admin

# ── Production stage (nginx) ─────────────────────────────────────────────────
FROM nginx:alpine AS runner

COPY --from=builder /app/admin/dist /usr/share/nginx/html

COPY admin/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
