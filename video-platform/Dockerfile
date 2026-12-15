# Image de production Ondo : Node.js 22 + FFmpeg de Debian (x264, x265, libwebp, zimg ; SVT-AV1 selon la version du paquet,
# vérifiable avec : docker run --rm IMAGE node scripts/check-config.js).
# Miroir possible : --build-arg NODE_IMAGE=public.ecr.aws/docker/library/node:22-trixie-slim
ARG NODE_IMAGE=node:22-trixie-slim
FROM ${NODE_IMAGE}

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .

ENV NODE_ENV=production PORT=3000 WORK_DIR=/work
RUN mkdir -p /work && chown node:node /work
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "index.js"]
