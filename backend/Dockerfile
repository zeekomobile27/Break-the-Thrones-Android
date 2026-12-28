FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY src ./src
COPY world ./world
USER node
ENV LOTV_LAYOUT_FILE=/app/world/village-001.json
ENV LOTV_SINGLE_AUTHORITY=true
EXPOSE 8080
CMD ["node","src/room-entry.mjs"]
