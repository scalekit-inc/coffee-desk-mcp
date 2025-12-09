# Use an official Node.js runtime as a base image
FROM node:24-alpine

# Set working directory
WORKDIR /app

# Copy package.json and package-lock.json (if present)
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy source files
COPY . .

# Compile TypeScript to JavaScript
RUN npm run build

# Expose port (default to 3002 unless overridden)
EXPOSE 3002

# Set environment variables at runtime if needed
ENV NODE_ENV=production

# Run the compiled app
CMD ["npm", "start"]