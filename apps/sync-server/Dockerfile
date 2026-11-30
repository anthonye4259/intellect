FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json tsconfig.packages.json ./
COPY apps ./apps
COPY packages ./packages
RUN npm ci --ignore-scripts
RUN npm run build --workspace @intellect/sync-server

FROM node:22-alpine
ENV NODE_ENV=production \
    INTELLECT_SYNC_HOST=0.0.0.0 \
    INTELLECT_SYNC_PORT=8787 \
    INTELLECT_SYNC_DATA_DIR=/data
WORKDIR /app
COPY --from=build /app/apps/sync-server/dist ./dist
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 8787
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "dist/server.js"]
