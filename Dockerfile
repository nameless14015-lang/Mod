FROM node:22-bookworm-slim

# Install Java 17 & Java 21 JDKs (for Minecraft 1.18-1.21.5 Gradle builds) + Gradle fallback
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    unzip \
    openjdk-17-jdk-headless \
    openjdk-21-jdk-headless \
    && rm -rf /var/lib/apt/lists/*

# Ensure standard JAVA_HOME symlinks exist regardless of architecture (amd64 / arm64)
RUN mkdir -p /opt/jdks && \
    ln -sfn "$(dirname "$(dirname "$(readlink -f /usr/lib/jvm/java-17-openjdk-*/bin/javac | head -n 1)")")" /opt/jdks/jdk-17 && \
    ln -sfn "$(dirname "$(dirname "$(readlink -f /usr/lib/jvm/java-21-openjdk-*/bin/javac | head -n 1)")")" /opt/jdks/jdk-21

ENV JAVA_17_HOME=/opt/jdks/jdk-17
ENV JAVA_21_HOME=/opt/jdks/jdk-21
ENV JAVA_HOME=/opt/jdks/jdk-21
ENV PATH="${JAVA_HOME}/bin:${PATH}"

WORKDIR /app

COPY package.json bun.lock* package-lock.json* ./
RUN npm install --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
