# syntax=docker/dockerfile:1

# ---- 1) Compilación del sitio estático ----
FROM node:22-slim AS build
WORKDIR /app

# Misma versión de pnpm que en desarrollo
RUN npm install -g pnpm@12.14.0

# Dependencias primero, para aprovechar la caché de capas
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Valores PÚBLICOS que Astro incrusta en la web al compilar (los pasa docker compose
# desde .env). Las claves secretas no se usan aquí y .dockerignore deja fuera el .env.
ARG SITE_URL
ARG PUBLIC_SUPABASE_URL
ARG PUBLIC_SUPABASE_KEY
ARG PUBLIC_UMAMI_WEBSITE_ID
ENV SITE_URL=$SITE_URL \
    PUBLIC_SUPABASE_URL=$PUBLIC_SUPABASE_URL \
    PUBLIC_SUPABASE_KEY=$PUBLIC_SUPABASE_KEY \
    PUBLIC_UMAMI_WEBSITE_ID=$PUBLIC_UMAMI_WEBSITE_ID

RUN pnpm build

# ---- 2) Servidor: solo nginx con los archivos generados ----
FROM nginx:1.29-alpine
# Como plantilla: al arrancar se rellena ${SUPABASE_URL} y se escribe en conf.d/default.conf
COPY docker/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q --spider http://127.0.0.1/ || exit 1
