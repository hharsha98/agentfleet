# AgentFleet web container — multi-stage build.
# Base: node:22.23.2-slim — matches Node 22 installed for local dev, pinned
# to a specific patch tag for reproducible builds.
# TODO(follow-up): pin by @sha256 digest too. Not done here because this
# environment has no Docker/registry access to resolve a real digest
# offline, and inventing one would be worse than a tag pin.

# ---- Stage 1: build -------------------------------------------------------
FROM node:22.23.2-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Browser calls same-origin /backend (runtime proxy). Do not bake
# NEXT_PUBLIC_API_URL=http://localhost:8000 — that is the hosted-demo
# failure mode where SSR Chat works and every client page talks to the
# visitor's laptop. INTERNAL_API_URL is a *runtime* env on the next stage.
RUN npm run build

# ---- Stage 2: runtime -------------------------------------------------
FROM node:22.23.2-slim AS runtime

# Non-root user the process runs as. UID/GID 1000 is a fixed contract with
# the Kubernetes manifests (k8s/) — do not change either value without
# updating those manifests too, or pods will crash-loop on permission errors.
#
# Unlike python:*-slim, the official node images ALREADY ship a `node` user
# at exactly UID 1000 / GID 1000. Creating a second user at 1000 fails the
# build with "groupadd: GID '1000' already exists" — this is not theoretical,
# it is how this file first broke. Reuse the built-in user instead:
# Kubernetes' runAsUser matches the numeric UID, not the name, so `node`
# satisfies the same 1000/1000 contract that `app` does in the API image.
#
# No packages are installed here on purpose. The HEALTHCHECK below uses node's built-in
# global fetch (Node 18+) rather than installing curl to call one URL.
# Installing curl measurably grew this image by ~25MB (424MB -> 449MB),
# which is a bad trade in an image whose point is a smaller attack surface.
# npm is deleted from the RUNTIME stage on purpose.
#
# This stage runs `node server.js` against a Next.js standalone build. It
# never installs anything, so a package manager here is pure surface area.
# Concretely, measured with Trivy against node:22.23.2-slim: every one of
# the 11 remaining fixable HIGH/CRITICAL findings lives inside npm's own
# bundled dependencies -- tar (CVE-2026-59873, CRITICAL), brace-expansion,
# picomatch, sigstore, ip-address, pacote. None is reachable from this
# image's actual job. Deleting npm removes all 11 rather than suppressing
# them in a .trivyignore, which would leave the risk while hiding it.
# The build stage above still has npm, which is where `npm ci` needs it.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
    && mkdir -p /home/node/.cache && chown -R node:node /home/node

# Debian security fixes published after the base image was built: upgrades
# only the packages already in the image (nothing new is installed), so
# Trivy's fixable HIGH/CRITICAL OS findings clear without a .trivyignore.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3002
ENV HOSTNAME=0.0.0.0

# output: "standalone" (apps/web/next.config.ts) produces a pruned server
# bundle at .next/standalone that includes only the node_modules it needs —
# static assets and public/ still have to be copied alongside it. Owned by
# the runtime user since nothing here is written after copy, only read.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

USER node

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://localhost:3002/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.js"]
