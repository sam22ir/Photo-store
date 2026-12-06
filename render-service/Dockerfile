# Lamsa Animate render service.
# Build from the REPOSITORY ROOT (the image needs src/animate.js and public/assets/animate too):
#   docker build -f render-service/Dockerfile -t lamsa-render .
#   docker run -p 8788:8788 -e RENDER_API_KEY=<long random secret> -e ALLOWED_ASSET_HOSTS=lamsa-studio.nafaa-store.workers.dev lamsa-render
# Not built or run yet in this repo's CI: try it once on the machine you will deploy to and watch /health.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ffmpeg ca-certificates fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    NODE_ENV=production \
    PORT=8788

WORKDIR /app/render-service
COPY render-service/package.json render-service/package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY render-service/server.js ./server.js
COPY render-service/project ./project
COPY src/animate.js /app/src/animate.js
COPY public/assets/animate /app/public/assets/animate

# Chrome has to run as root inside the container (the render passes --no-sandbox); the container is the sandbox.
EXPOSE 8788
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+(process.env.PORT||8788)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
