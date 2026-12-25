FROM node:24-slim AS build
WORKDIR /app
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
# Includes packages/effects (the agent library), which `npm run build` compiles first and bundles into the server.
# Keys are not baked in: pass TYPESAFE_API_KEY and HF_TOKEN at run time (Secret Manager on Cloud Run).
COPY . .
RUN npm ci && npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 DATA_DIR=/app/data
COPY --from=build /app/packages/server/dist ./packages/server/dist
COPY --from=build /app/packages/client/dist ./packages/client/dist
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node", "packages/server/dist/server.cjs"]
