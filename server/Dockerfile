FROM node:22-alpine
WORKDIR /app
COPY app.mjs main.mjs ./
ENV DB_PATH=/data/sync.db PORT=3000 NODE_NO_WARNINGS=1
EXPOSE 3000
CMD ["node", "main.mjs"]
