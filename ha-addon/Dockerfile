# Builds the add-on from the GitHub release tag that matches `version` in config.yaml
# (version 1.1.0 -> tag v1.1.0). The Home Assistant build context is only this folder,
# so the app source is downloaded instead of copied.
FROM node:24-alpine

ARG BUILD_VERSION
ARG BUILD_ARCH

WORKDIR /app
ADD https://github.com/matswi/leavehome/archive/refs/tags/v${BUILD_VERSION}.tar.gz /tmp/src.tar.gz
RUN tar -xzf /tmp/src.tar.gz --strip-components=1 -C /app \
    && rm /tmp/src.tar.gz \
    && rm -rf /app/test /app/ha-addon

# Node's built-in ICU knows the time zones, so TZ works without the tzdata package.
ENV PORT=8080 \
    SETTINGS_FILE=/data/settings.json \
    OPTIONS_FILE=/data/options.json \
    TZ=Europe/Stockholm \
    NODE_ENV=production

LABEL io.hass.version="${BUILD_VERSION}" \
      io.hass.type="app" \
      io.hass.arch="${BUILD_ARCH}"

CMD ["node", "server.js"]
