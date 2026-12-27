# Marco's published image with nothing added but how it starts: the Supervisor makes /data for root, so it starts as root
# and becomes the image's own user before the server loads (server/haStart.js). Building it takes seconds: there is
# nothing to compile and nothing to download but that image.
# BUILD_VERSION is `version` in config.yaml; the Supervisor passes it.
ARG BUILD_VERSION=latest
FROM ghcr.io/mr-reb00t/marco:${BUILD_VERSION}
USER root
CMD ["node", "server/haStart.js"]
