# Marco: multi-stage image (build the web UI, then a slim runtime with production deps only). Releases publish it as
# ghcr.io/mr-reb00t/marco for amd64, arm64 and arm/v7 (.github/workflows/release.yml). Everything that runs, runs in the
# build stages on the machine that builds, and the runtime stage only copies: no emulation is needed for the other
# platforms. The production deps are plain JavaScript but one, the optional sharp (server/imageOps.js), which npm
# downloads ready made for the platform it is told.
# The base image is named by its digest (the index, so it is the same one for every platform): what is built today is what
# was tested. Dependabot proposes the new ones (.github/dependabot.yml); all three lines change together.

# ---- build ---------------------------------------------------------------------------------
FROM --platform=$BUILDPLATFORM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts ./
# the whole folder: vite.config.ts imports helpers from it
COPY scripts ./scripts
COPY web ./web
COPY server ./server
RUN npm run build

# ---- production dependencies --------------------------------------------------------------
FROM --platform=$BUILDPLATFORM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS deps
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json ./
# (there is no sharp for arm/v7 with musl: Marco runs without it there)
RUN case "$TARGETARCH" in amd64) cpu=x64 ;; *) cpu="$TARGETARCH" ;; esac; \
    npm ci --omit=dev --no-audit --no-fund --os=linux --libc=musl --cpu="$cpu" && mkdir /data
# native code built here would be the building machine's: only sharp's own files may be there
RUN ! find node_modules -name '*.node' -not -path 'node_modules/@img/*' | grep .

# ---- runtime -------------------------------------------------------------------------------
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
# SETUP_REQUIRE_TOKEN: inside a container the client address is not reliable (docker-proxy, Docker Desktop,
# rootless networking and same-host reverse proxies all show up as a private gateway address), so the setup
# wizard always asks for the one-time token printed in the log (docker compose logs | grep setup).
LABEL org.opencontainers.image.title="Marco" \
      org.opencontainers.image.description="Your family's day, framed. Self-hosted family wall calendar and dashboard." \
      org.opencontainers.image.source="https://github.com/mr-reb00t/marco" \
      org.opencontainers.image.licenses="MIT"
# MARCO_INSTALL=docker: the admin shows how to update a container (docker compose pull, docker compose up -d) and never
# offers the update button.
ENV NODE_ENV=production \
    MARCO_INSTALL=docker \
    PORT=3000 \
    DATA_DIR=/data \
    SETUP_REQUIRE_TOKEN=1
WORKDIR /app
COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY server ./server
COPY --from=build /app/dist ./dist
COPY --from=deps --chown=node:node /data /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.js"]
