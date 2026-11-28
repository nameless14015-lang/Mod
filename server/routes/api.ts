import fs from 'node:fs/promises';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type { ModLoader } from '../../src/types/mod.ts';
import { MINECRAFT_VERSIONS, MINOR_COMPATIBLE_WINDOWS, findVersionInfo } from '../data/versions.ts';
import { ENGINE_CAPABILITY_REGISTRY, analyzeCompatibility } from '../engine/capabilities.ts';
import {
  detectCompilerEnvironment,
  getCompileJobRecord,
  inspectAndRegisterSourceZip,
  startCompileJob
} from '../engine/modCompiler.ts';
import { lookupOfficialModrinthBuilds } from '../engine/modrinthLookup.ts';
import { extractPortableAssetsAndDataPack } from '../engine/packExtractor.ts';
import { buildProjectExportZip } from '../engine/projectExporter.ts';
import { SAMPLE_MODS, generateSampleModJar, type SampleModId } from '../engine/sampleGenerator.ts';
import {
  buildCompatibilityReportText,
  createConversionJob,
  getJobRecord,
  getRetentionMinutes,
  getUploadedMod,
  registerUploadedMod
} from '../worker/jobQueue.ts';

function getMaxUploadBytes(): number {
  const mb = Number.parseInt(process.env.MAX_UPLOAD_MB || '50', 10);
  const clampedMb = Number.isFinite(mb) && mb > 0 ? Math.min(mb, 200) : 50;
  return clampedMb * 1024 * 1024;
}

const VALID_LOADERS: ReadonlySet<string> = new Set(['forge', 'fabric', 'neoforge']);

function isModLoader(value: unknown): value is ModLoader {
  return typeof value === 'string' && VALID_LOADERS.has(value);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: getMaxUploadBytes(),
    files: 1
  }
});

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      maxUploadMb: Math.round(getMaxUploadBytes() / (1024 * 1024)),
      retentionMinutes: getRetentionMinutes()
    });
  });

  router.get('/versions', (_req: Request, res: Response) => {
    res.json({
      versions: MINECRAFT_VERSIONS,
      minorCompatibleWindows: MINOR_COMPATIBLE_WINDOWS,
      capabilities: ENGINE_CAPABILITY_REGISTRY
    });
  });

  router.get('/samples', (_req: Request, res: Response) => {
    res.json({ samples: SAMPLE_MODS });
  });

  router.get('/samples/:sampleId', async (req: Request, res: Response) => {
    const sampleId = req.params.sampleId;
    if (sampleId !== 'sample-fabric-datapack' && sampleId !== 'sample-forge-compiled') {
      res.status(404).json({ error: 'Sample mod not found.' });
      return;
    }
    const { fileName, buffer } = await generateSampleModJar(sampleId);
    res.setHeader('Content-Type', 'application/java-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  });

  router.post(
    '/mods/upload',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('modFile')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              error: `Uploaded file exceeds the ${Math.round(getMaxUploadBytes() / (1024 * 1024))} MB upload limit.`
            });
            return;
          }
          res.status(400).json({ error: `Upload error: ${err.message}` });
          return;
        }
        if (err) {
          res.status(400).json({ error: 'Unable to process file upload.' });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No .jar file provided.' });
        return;
      }

      if (!file.originalname.toLowerCase().endsWith('.jar')) {
        res.status(400).json({ error: 'Only Minecraft .jar mod files are accepted.' });
        return;
      }

      try {
        const inspection = await registerUploadedMod(file.buffer, file.originalname);
        res.status(201).json({ inspection });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to inspect uploaded JAR file.';
        res.status(400).json({ error: message });
      }
    }
  );

  router.post('/mods/load-sample', async (req: Request, res: Response) => {
    const sampleId = req.body?.sampleId as SampleModId | undefined;
    if (sampleId !== 'sample-fabric-datapack' && sampleId !== 'sample-forge-compiled') {
      res.status(400).json({ error: 'Invalid sampleId requested.' });
      return;
    }

    try {
      const { fileName, buffer } = await generateSampleModJar(sampleId);
      const inspection = await registerUploadedMod(buffer, fileName);
      res.status(201).json({ inspection });
    } catch {
      res.status(500).json({ error: 'Failed to prepare sample mod archive.' });
    }
  });

  router.post('/mods/analyze', (req: Request, res: Response) => {
    const { uploadId, sourceVersion, sourceLoader, targetVersion, targetLoader } = req.body ?? {};
    if (typeof uploadId !== 'string' || !uploadId.trim()) {
      res.status(400).json({ error: 'uploadId is required.' });
      return;
    }
    if (
      typeof sourceVersion !== 'string' ||
      typeof targetVersion !== 'string' ||
      !isModLoader(sourceLoader) ||
      !isModLoader(targetLoader)
    ) {
      res.status(400).json({ error: 'Valid sourceVersion, sourceLoader, targetVersion, and targetLoader are required.' });
      return;
    }

    const stored = getUploadedMod(uploadId);
    if (!stored) {
      res.status(404).json({ error: 'Uploaded mod session expired. Please upload the .jar file again.' });
      return;
    }

    const analysis = analyzeCompatibility(
      stored.inspection,
      sourceVersion,
      sourceLoader,
      targetVersion,
      targetLoader
    );

    res.json({ analysis });
  });

  router.post('/jobs', (req: Request, res: Response) => {
    const { uploadId, sourceVersion, sourceLoader, targetVersion, targetLoader } = req.body ?? {};

    if (typeof uploadId !== 'string' || !uploadId.trim()) {
      res.status(400).json({ error: 'uploadId is required.' });
      return;
    }
    if (
      typeof sourceVersion !== 'string' ||
      typeof targetVersion !== 'string' ||
      !findVersionInfo(sourceVersion) ||
      !findVersionInfo(targetVersion)
    ) {
      res.status(400).json({ error: 'Please select valid Minecraft source and target versions.' });
      return;
    }
    if (!isModLoader(sourceLoader) || !isModLoader(targetLoader)) {
      res.status(400).json({ error: 'Loader must be forge, fabric, or neoforge.' });
      return;
    }

    try {
      const job = createConversionJob({
        uploadId,
        sourceVersion,
        sourceLoader,
        targetVersion,
        targetLoader
      });
      res.status(202).json({ job });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start conversion job.';
      res.status(404).json({ error: message });
    }
  });

  router.get('/jobs/:jobId', (req: Request, res: Response) => {
    const record = getJobRecord(req.params.jobId);
    if (!record) {
      res.status(404).json({ error: 'Conversion job not found or expired.' });
      return;
    }
    res.json({ job: record.job });
  });

  router.get('/jobs/:jobId/download', async (req: Request, res: Response) => {
    const record = getJobRecord(req.params.jobId);
    if (!record) {
      res.status(404).json({ error: 'Conversion job not found or expired.' });
      return;
    }

    if (record.job.status !== 'succeeded' || !record.outputFilePath || !record.job.result?.outputFileName) {
      res.status(409).json({
        error: 'Converted mod file is not available because this job did not complete successfully.'
      });
      return;
    }

    try {
      const fileBuffer = await fs.readFile(record.outputFilePath);
      const safeDownloadName = record.job.result.outputFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/java-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(fileBuffer);
    } catch {
      if (record.job.result) {
        record.job.result.downloadAvailable = false;
      }
      res.status(410).json({
        error: 'The temporary converted file has expired and was removed by retention cleanup.'
      });
    }
  });

  router.get('/jobs/:jobId/report', (req: Request, res: Response) => {
    const record = getJobRecord(req.params.jobId);
    if (!record) {
      res.status(404).json({ error: 'Conversion job not found or expired.' });
      return;
    }

    const reportText = buildCompatibilityReportText(record.job);
    const safeBase = record.job.originalFileName.replace(/\.jar$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeBase}-compatibility-report.txt"`
    );
    res.send(reportText);
  });

  router.get('/jobs/:jobId/modrinth', async (req: Request, res: Response) => {
    const record = getJobRecord(req.params.jobId);
    if (!record || !record.job.inspection) {
      res.status(404).json({ error: 'Conversion job not found or inspection unavailable.' });
      return;
    }

    const modrinth = await lookupOfficialModrinthBuilds(
      record.job.inspection,
      record.job.targetVersion,
      record.job.targetLoader
    );
    res.json({ modrinth });
  });

  router.get('/jobs/:jobId/extract-pack', async (req: Request, res: Response) => {
    const record = getJobRecord(req.params.jobId);
    if (!record || !record.job.inspection) {
      res.status(404).json({ error: 'Conversion job not found or expired.' });
      return;
    }

    const upload = getUploadedMod(record.job.uploadId);
    if (!upload) {
      res.status(410).json({
        error: 'Uploaded JAR has expired from temporary storage. Please upload the .jar again to extract assets/data.'
      });
      return;
    }

    try {
      const inputBuffer = await fs.readFile(upload.filePath);
      const extracted = await extractPortableAssetsAndDataPack(
        inputBuffer,
        record.job.inspection,
        record.job.targetVersion
      );
      const safeFileName = extracted.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(extracted.zipBuffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to extract portable assets/data.';
      res.status(400).json({ error: msg });
    }
  });

  // --- Source .zip -> .jar Compiler & Project Export ---
  router.get('/compiler/status', async (_req: Request, res: Response) => {
    const status = await detectCompilerEnvironment();
    res.json({ status });
  });

  router.post(
    '/compiler/upload',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('sourceZip')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              error: `Uploaded source archive exceeds the ${Math.round(getMaxUploadBytes() / (1024 * 1024))} MB limit.`
            });
            return;
          }
          res.status(400).json({ error: `Upload error: ${err.message}` });
          return;
        }
        if (err) {
          res.status(400).json({ error: 'Unable to process source archive upload.' });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No .zip file provided.' });
        return;
      }
      if (!file.originalname.toLowerCase().endsWith('.zip')) {
        res.status(400).json({ error: 'Only .zip source archives are accepted by the compiler.' });
        return;
      }
      try {
        const inspection = await inspectAndRegisterSourceZip(file.buffer, file.originalname);
        res.status(201).json({ inspection });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to inspect source .zip.';
        res.status(400).json({ error: msg });
      }
    }
  );

  router.post('/compiler/jobs', (req: Request, res: Response) => {
    const { uploadId, targetLoader, targetVersion } = req.body ?? {};
    if (typeof uploadId !== 'string' || !uploadId.trim()) {
      res.status(400).json({ error: 'uploadId is required.' });
      return;
    }
    if (!isModLoader(targetLoader) || typeof targetVersion !== 'string' || !findVersionInfo(targetVersion)) {
      res.status(400).json({ error: 'Valid targetLoader and targetVersion are required.' });
      return;
    }

    try {
      const job = startCompileJob({ uploadId, targetLoader, targetVersion });
      res.status(202).json({ job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start compile job.';
      res.status(404).json({ error: msg });
    }
  });

  router.get('/compiler/jobs/:jobId', (req: Request, res: Response) => {
    const record = getCompileJobRecord(req.params.jobId);
    if (!record) {
      res.status(404).json({ error: 'Compile job not found or expired.' });
      return;
    }
    res.json({ job: record.job });
  });

  router.get('/compiler/jobs/:jobId/download', async (req: Request, res: Response) => {
    const record = getCompileJobRecord(req.params.jobId);
    if (!record) {
      res.status(404).json({ error: 'Compile job not found or expired.' });
      return;
    }
    if (record.job.status !== 'succeeded' || !record.outputFilePath || !record.job.outputFileName) {
      res.status(409).json({ error: 'Compiled .jar is not available because the build did not succeed.' });
      return;
    }
    try {
      const buf = await fs.readFile(record.outputFilePath);
      const safeName = record.job.outputFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/java-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    } catch {
      res.status(410).json({ error: 'Compiled file expired from temporary storage.' });
    }
  });

  router.get('/project/export', async (_req: Request, res: Response) => {
    try {
      const zipBuffer = await buildProjectExportZip();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="onick-mod-converter-project.zip"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(zipBuffer);
    } catch {
      res.status(500).json({ error: 'Failed to package project source files.' });
    }
  });

  return router;
}
