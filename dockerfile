# Use Node 20 (Next.js and modern APIs require >=20.9.0)
FROM node:20.11.1-alpine

# Set working directory
WORKDIR /app

# Copy package files and install dependencies
COPY package.json package-lock.json ./
RUN npm install --production
# RUN npm install -g prisma
# RUN npx prisma generate

# Copy source code
COPY . .

# Set environment variable
ENV NODE_ENV=production

# Expose backend port
EXPOSE 4000

# Start the server
CMD ["npm", "start"]
