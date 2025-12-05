FROM node:18-alpine

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm install
RUN npm install -g typescript ts-node

COPY . .

EXPOSE 4000

CMD ["npx", "ts-node", "src/datanode/app.ts"]