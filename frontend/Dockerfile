# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:20-slim AS builder

WORKDIR /app

ARG VITE_API_BASE=""
ENV VITE_API_BASE=$VITE_API_BASE

COPY frontend/package*.json ./frontend/
RUN npm ci --prefix frontend

COPY packages/shared-ui/src ./packages/shared-ui/src
COPY frontend/index.html frontend/tsconfig.json frontend/tsconfig.node.json frontend/vite.config.ts frontend/tailwind.config.js frontend/postcss.config.js ./frontend/
COPY frontend/public ./frontend/public
COPY frontend/src ./frontend/src

RUN npm run build --prefix frontend

# ── Production stage (nginx) ─────────────────────────────────────────────────
FROM nginx:alpine AS runner

COPY --from=builder /app/frontend/dist /usr/share/nginx/html

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
