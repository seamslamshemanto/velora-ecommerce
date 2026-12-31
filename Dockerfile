FROM node:22-slim

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
RUN mkdir -p data public/uploads

EXPOSE 8099
CMD ["npm", "start"]
