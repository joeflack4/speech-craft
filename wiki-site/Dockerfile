# The wiki's site. The wiki's content is the folder wiki/ beside this file (node prepare-wiki.mjs <checkout>);
# nothing secret is baked in. The help service and the codes are given when it starts (see docs/wiki-site.md).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY build.mjs ./
COPY src ./src
COPY public ./public
COPY wiki ./wiki
RUN node build.mjs wiki dist

# The server itself needs no packages: only its own code and the pages.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY package.json server.mjs ./
COPY src ./src
COPY --from=build /app/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
