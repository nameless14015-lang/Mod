FROM eclipse-temurin:17-jdk-jammy AS jdk17
FROM eclipse-temurin:21-jdk-jammy AS jdk21

FROM node:22-bookworm-slim

# Utilities
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    unzip \
    && rm -rf /var/lib/apt/lists/*

# Java 17 & Java 21 JDKs (for Minecraft 1.18-1.21.5 Gradle builds), multi-arch via Temurin images
COPY --from=jdk17 /opt/java/openjdk /opt/jdks/jdk-17
COPY --from=jdk21 /opt/java/openjdk /opt/jdks/jdk-21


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
