ARG ALPINE_VERSION=3.23

FROM rust:1-alpine${ALPINE_VERSION} AS build
RUN apk add --no-cache build-base cmake pkgconfig python3-dev
WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/target \
    RUSTFLAGS="${RUSTFLAGS:+$RUSTFLAGS }-C target-feature=-crt-static" \
    cargo "+${RUST_VERSION}" build --locked --release -p moviepilot-cli --bins \
 && mkdir -p /out \
 && cp target/release/mpc target/release/mpd /out/ \
 && strip /out/mpc /out/mpd

FROM alpine:${ALPINE_VERSION}
RUN apk add --no-cache ca-certificates libgcc python3 tini tzdata

ARG MOVIEPILOT_UID=1000
ARG MOVIEPILOT_GID=1000
RUN mkdir -p /data \
 && addgroup -g "${MOVIEPILOT_GID}" moviepilot \
 && adduser -D -u "${MOVIEPILOT_UID}" -G moviepilot -h /data/home -s /sbin/nologin moviepilot \
 && chown -R moviepilot:moviepilot /data

COPY --from=build /out/mpc /out/mpd /usr/local/bin/
COPY packages/compat/bridge/ /usr/local/bin/compat/bridge/
COPY docker/entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh

ENV DOCKER_CONTAINER=true \
    USER=moviepilot
VOLUME ["/data"]
EXPOSE 3032
WORKDIR /data
USER moviepilot
RUN /sbin/tini --version && mpc --version && mpd --version \
 && python3 -I -B -c 'import runpy; runpy.run_path("/usr/local/bin/compat/bridge/host.py")'
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD mpc daemon status | grep -Eq '"state":"(running|setup_required)"'
ENTRYPOINT ["/sbin/tini", "-g", "--", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["mpd"]
