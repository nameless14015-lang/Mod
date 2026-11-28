# ONICK MOD CONVERTER

A full-stack Minecraft mod compatibility inspection and conversion platform built with **React + TypeScript + Tailwind CSS** on the frontend and **Node.js + Express** on the backend.

## Architecture & Key Features

- **Safe Static JAR Inspection (`/api/mods/upload`)**: Validates `.jar` (ZIP) magic headers, CRC32 checksums, entry count limits, and Zip-Slip path safety without executing uploaded files. Parses `fabric.mod.json`, `META-INF/mods.toml`, `META-INF/neoforge.mods.toml`, `mcmod.info`, `MANIFEST.MF`, `pack.mcmeta`, Mixin configs, and Java `.class` major bytecode versions.
- **Honest Compatibility Registry (`/api/mods/analyze`)**: Never fakes unsupported conversions.
  - **Supported Conversions**:
    - **Data & Resource Mod Migration (0 `.class` files, 0 Mixins)**: Migrates `1.18.2 – 1.21.5` data/resource-only mod JARs across Forge (`lowcodefml`), Fabric, and NeoForge, updates `pack.mcmeta` `pack_format`, and performs Minecraft 1.21 plural-to-singular datapack directory migration (`recipes -> recipe`, `loot_tables -> loot_table`, `tags/items -> tags/item`, etc.).
    - **Same-Loader Minor Patch Adapter (0 Mixins)**: Updates descriptor version constraints and `pack.mcmeta` within compatible patch windows (`1.20–1.20.1`, `1.20.2–1.20.4`, `1.21–1.21.1`, `1.21.3–1.21.4`).
  - **Safely Blocked Conversions**: Cross-loader compiled mods, cross-major compiled mods (e.g. `1.20.1 -> 1.21.4` Java 17 to Java 21 / Data Components), and compiled mods with Mixin configurations stop safely and generate a downloadable plain-text Compatibility Report (`/api/jobs/:jobId/report`).
- **Background Worker & Retention Cleanup**: Isolated per-job temp storage under the OS temp directory, configurable job timeout, concurrency cap, and automatic file purge (`FILE_RETENTION_MINUTES=30`).

## Local Setup & Run Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables** (optional — defaults work out of the box):
   Copy `.env.example` to `.env` and adjust values if needed:
   ```env
   PORT=3000
   MAX_UPLOAD_MB=50
   JOB_TIMEOUT_MS=60000
   FILE_RETENTION_MINUTES=30
   MAX_CONCURRENT_JOBS=4
   ```

3. **Start development server** (runs Express API + Vite frontend middleware on port `3000`):
   ```bash
   npm run dev
   ```

4. **Type-check and production build**:
   ```bash
   npm run lint
   npm run build
   npm start
   ```

## Folder Structure

- `server.ts` — Express server entry point, Vite dev middleware, static `dist/` production serving, and periodic cleanup interval.
- `server/data/versions.ts` — Maintained Minecraft version catalogue (1.7.10 – 1.21.5) with Java versions, pack formats, and loader availability.
- `server/engine/jarInspector.ts` — Static ZIP/JAR metadata & bytecode header inspector.
- `server/engine/capabilities.ts` — Capability registry and compatibility analyzer.
- `server/engine/converter.ts` — Modular loader/pack transformation pipeline & post-build validator.
- `server/engine/sampleGenerator.ts` — Generates two real test `.jar` files (`sample-fabric-datapack` and `sample-forge-compiled`).
- `server/worker/jobQueue.ts` — Local in-process development worker queue and retention cleanup.
- `server/routes/api.ts` — REST endpoints for upload, sample loading, pre-flight analysis, job creation/polling, report download, and validated JAR download.
- `src/` — React + TypeScript multi-page UI (`Home`, `Converter`, `Versions`, `How It Works`, `History`, `About`).

## Production Scaling Notes

The current implementation uses an in-process Node.js development job queue and local OS temp directory storage. For multi-instance production deployments, replace `server/worker/jobQueue.ts` with a persistent queue (e.g., Redis + BullMQ), object storage (S3/GCS) for temporary artifacts, and—if adding compiled Java mod migration—isolated container workers running JDK 17/21 + Gradle/Loom/NeoGradle toolchains.
