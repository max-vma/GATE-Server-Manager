FROM node:24-bookworm AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && pnpm prune --prod

FROM node:24-bookworm AS runtime
RUN dpkg --add-architecture i386 \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
      ca-certificates \
      lib32gcc-s1 \
      lib32stdc++6 \
      libcurl4-gnutls-dev:i386 \
      wine \
      wine32:i386 \
      wine64 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 gate \
    && useradd --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin gate \
    && mkdir -p /app/out /data /game/server /backups \
    && chown -R 10001:10001 /app /data /game /backups
WORKDIR /app
COPY --from=build --chown=10001:10001 /app/out ./out
COPY --from=build --chown=10001:10001 /app/node_modules ./node_modules
COPY --chown=10001:10001 docker/backend.json ./backend.json
ENV HOME=/home/gate \
    WINEPREFIX=/game/.wine \
    WINEDEBUG=-all
USER 10001:10001
EXPOSE 3210/tcp 7777/udp 27015/udp
STOPSIGNAL SIGTERM
CMD ["node", "out/backend/index.js"]
