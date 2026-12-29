FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
RUN npx prisma generate && npm run build

# Dependensi CLI minimal (versi tepat dari package-lock.json) untuk migrasi Prisma dan skrip operasional.
FROM node:22-alpine AS cli
WORKDIR /cli
RUN apk add --no-cache libc6-compat openssl
COPY package-lock.json /tmp/package-lock.json
RUN node -e 'const p=require("/tmp/package-lock.json").packages;console.log(["prisma","@prisma/adapter-pg","bcryptjs","tsx","dotenv"].map(k=>`${k}@${p["node_modules/"+k].version}`).join(" "))' \
    | xargs npm install --no-save --no-audit --no-fund \
    && rm -f /tmp/package-lock.json

FROM node:22-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl tzdata su-exec
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 TZ=Asia/Jakarta

COPY --from=cli /cli/node_modules ./node_modules
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src/lib/ledger ./src/lib/ledger
COPY deploy/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# Pastikan akhir baris LF (file dari Windows) dan bisa dieksekusi.
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000
# Entrypoint menyiapkan folder sebagai root lalu menjalankan aplikasi sebagai "node".
ENTRYPOINT ["docker-entrypoint.sh"]
