FROM node:18-alpine

WORKDIR /usr/src/app

COPY package*.json ./

# Install dependencies + types yang kurang
RUN npm install
RUN npm install --save-dev @types/pg @types/node @types/express
RUN npm install -g typescript ts-node

COPY . .

EXPOSE 5000

CMD ["npx", "ts-node", "src/master/app.ts"]