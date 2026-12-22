FROM node:24-alpine

WORKDIR /app

COPY package.json ./
COPY server ./server
COPY public ./public

RUN mkdir -p /app/data

ENV HOST=0.0.0.0
ENV PORT=7860
ENV SEED_DEMO_DATA=true

EXPOSE 7860

CMD ["node", "server/index.js"]
