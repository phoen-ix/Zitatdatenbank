# The site's server: SvelteKit built for Node. It is the only container that publishes a port.
FROM node:26.13.1-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:26.13.1-trixie-slim
WORKDIR /app
ENV NODE_ENV=production PORT=5000
# adapter-node's output needs no node_modules: the build bundles what the server imports.
COPY --from=build /app/build ./build
COPY --from=build /app/package.json ./
USER node
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:5000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

# BEHIND_PROXY=N (the operator's one setting): the visitor's address is the Nth entry from the right in
# X-Forwarded-For. 0 (default): the address of the connection itself.
CMD ["sh", "-c", "if [ \"${BEHIND_PROXY:-0}\" -gt 0 ]; then export ADDRESS_HEADER=x-forwarded-for XFF_DEPTH=\"$BEHIND_PROXY\"; fi; exec node build"]
