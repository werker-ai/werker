FROM docker:27-cli AS docker
FROM node:24.15.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git openssh-client \
	&& rm -rf /var/lib/apt/lists/* \
	&& npm install --global pnpm@12.11.2
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /app
COPY . .
# This adapter version fixes its request origin at build time.
ARG WERKER_ORIGIN=http://localhost:5231
ENV ORIGIN=$WERKER_ORIGIN
# The web app only: an install does not serve the public site (apps/site).
RUN pnpm install --frozen-lockfile && pnpm --filter @werkerai/web build
ENTRYPOINT ["node", "deploy/start.ts"]
