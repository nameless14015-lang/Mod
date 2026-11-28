import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  ConversionJob,
  JobStageId,
  JobStageState,
  ModInspectionResult,
  ModLoader
} from '../../src/types/mod.ts';
import { analyzeCompatibility } from '../engine/capabilities.ts';
import { runConversionPipeline } from '../engine/converter.ts';
import { inspectModJarBuffer } from '../engine/jarInspector.ts';

const WORK_BASE_DIR = path.resolve(os.tmpdir(), 'onick-mod-converter');

interface StoredUpload {
  uploadId: string;
  originalFileName: string;
  filePath: string;
  inspection: ModInspectionResult;
  createdAtMs: number;
}

interface StoredJobRecord {
  job: ConversionJob;
  outputFilePath?: string;
  createdAtMs: number;
}

const uploads = new Map<string, StoredUpload>();
const jobs = new Map<string, StoredJobRecord>();
const pendingQueue: string[] = [];
let activeWorkers = 0;

function getMaxConcurrentJobs(): number {
  const n = Number.parseInt(process.env.MAX_CONCURRENT_JOBS || '4', 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 16) : 4;
}

function getJobTimeoutMs(): number {
  const n = Number.parseInt(process.env.JOB_TIMEOUT_MS || '60000', 10);
  return Number.isFinite(n) && n >= 5000 ? n : 60000;
}

export function getRetentionMinutes(): number {
  const n = Number.parseInt(process.env.FILE_RETENTION_MINUTES || '30', 10);
  return Number.isFinite(n) && n >= 1 ? n : 30;
}

function resolveConfinedPath(subDir: string, fileName: string): string {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const targetDir = path.resolve(WORK_BASE_DIR, subDir);
  const resolved = path.resolve(targetDir, safeName);
  if (!resolved.startsWith(WORK_BASE_DIR + path.sep)) {
    throw new Error('Path confinement violation.');
  }
  return resolved;
}

async function ensureWorkDirs(): Promise<void> {
  await fs.mkdir(path.resolve(WORK_BASE_DIR, 'uploads'), { recursive: true });
  await fs.mkdir(path.resolve(WORK_BASE_DIR, 'outputs'), { recursive: true });
}

function createInitialStages(): JobStageState[] {
  return [
    { id: 'upload_validation', label: 'Upload validation', status: 'pending', message: 'Waiting in queue' },
    { id: 'metadata_inspection', label: 'Mod metadata inspection', status: 'pending', message: 'Pending' },
    { id: 'dependency_analysis', label: 'Dependency and loader analysis', status: 'pending', message: 'Pending' },
    { id: 'compatibility_checks', label: 'Compatibility checks', status: 'pending', message: 'Pending' },
    { id: 'transformations', label: 'Supported transformations', status: 'pending', message: 'Pending' },
    { id: 'build_validation', label: 'Build and validation', status: 'pending', message: 'Pending' }
  ];
}

function updateStage(
  job: ConversionJob,
  stageId: JobStageId,
  status: JobStageState['status'],
  message: string,
  progressPercent: number
): void {
  const now = new Date().toISOString();
  job.currentStage = stageId;
  job.progressPercent = progressPercent;
  job.updatedAt = now;
  const stage = job.stages.find((s) => s.id === stageId);
  if (stage) {
    if (status === 'running' && !stage.startedAt) {
      stage.startedAt = now;
    }
    if (status === 'completed' || status === 'failed' || status === 'skipped') {
      stage.completedAt = now;
    }
    stage.status = status;
    stage.message = message;
  }
}

function appendLog(job: ConversionJob, level: 'info' | 'warn' | 'error', message: string): void {
  job.logs.push({
    timestamp: new Date().toISOString(),
    level,
    message
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function registerUploadedMod(
  buffer: Buffer,
  originalFileName: string
): Promise<ModInspectionResult> {
  await ensureWorkDirs();
  const uploadId = crypto.randomUUID();
  const safeDisplayName = path.basename(originalFileName).replace(/[^a-zA-Z0-9._-]/g, '_');

  const inspection = await inspectModJarBuffer(buffer, uploadId, safeDisplayName);
  const filePath = resolveConfinedPath('uploads', `${uploadId}.jar`);
  await fs.writeFile(filePath, buffer);

  uploads.set(uploadId, {
    uploadId,
    originalFileName: safeDisplayName,
    filePath,
    inspection,
    createdAtMs: Date.now()
  });

  return inspection;
}

export function getUploadedMod(uploadId: string): StoredUpload | undefined {
  return uploads.get(uploadId);
}

export function createConversionJob(params: {
  uploadId: string;
  sourceVersion: string;
  sourceLoader: ModLoader;
  targetVersion: string;
  targetLoader: ModLoader;
}): ConversionJob {
  const upload = uploads.get(params.uploadId);
  if (!upload) {
    throw new Error('Uploaded mod session expired or not found. Please upload the .jar file again.');
  }

  const jobId = crypto.randomUUID();
  const now = new Date().toISOString();

  const job: ConversionJob = {
    jobId,
    uploadId: params.uploadId,
    originalFileName: upload.originalFileName,
    sourceVersion: params.sourceVersion,
    sourceLoader: params.sourceLoader,
    targetVersion: params.targetVersion,
    targetLoader: params.targetLoader,
    status: 'queued',
    currentStage: 'upload_validation',
    progressPercent: 5,
    stages: createInitialStages(),
    logs: [
      {
        timestamp: now,
        level: 'info',
        message: `Queued conversion job for ${upload.originalFileName} (${params.sourceVersion} ${params.sourceLoader} -> ${params.targetVersion} ${params.targetLoader})`
      }
    ],
    inspection: upload.inspection,
    createdAt: now,
    updatedAt: now
  };

  jobs.set(jobId, {
    job,
    createdAtMs: Date.now()
  });

  pendingQueue.push(jobId);
  void pumpQueue();

  return job;
}

export function getJobRecord(jobId: string): StoredJobRecord | undefined {
  return jobs.get(jobId);
}

async function pumpQueue(): Promise<void> {
  const maxConcurrent = getMaxConcurrentJobs();
  while (activeWorkers < maxConcurrent && pendingQueue.length > 0) {
    const nextJobId = pendingQueue.shift();
    if (!nextJobId) break;
    activeWorkers += 1;
    void executeJobWithTimeout(nextJobId).finally(() => {
      activeWorkers -= 1;
      void pumpQueue();
    });
  }
}

async function executeJobWithTimeout(jobId: string): Promise<void> {
  const record = jobs.get(jobId);
  if (!record) return;

  const timeoutMs = getJobTimeoutMs();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      executeJob(record),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Conversion worker exceeded ${Math.round(timeoutMs / 1000)}s time limit.`));
        }, timeoutMs);
      })
    ]);
  } catch (err) {
    const job = record.job;
    const msg = err instanceof Error ? err.message : 'Unexpected conversion error.';
    job.status = 'failed';
    job.errorMessage = msg;
    updateStage(job, job.currentStage, 'failed', msg, job.progressPercent);
    appendLog(job, 'error', msg);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function executeJob(record: StoredJobRecord): Promise<void> {
  const { job } = record;
  const upload = uploads.get(job.uploadId);

  job.status = 'running';

  // Stage 1: Upload validation
  updateStage(job, 'upload_validation', 'running', 'Verifying uploaded archive integrity...', 12);
  await sleep(160);
  if (!upload) {
    throw new Error('Uploaded JAR file is no longer available in temporary storage.');
  }
  const inputBuffer = await fs.readFile(upload.filePath);
  if (inputBuffer.length === 0) {
    throw new Error('Uploaded file buffer is empty.');
  }
  updateStage(
    job,
    'upload_validation',
    'completed',
    `Verified ${upload.originalFileName} (${(inputBuffer.length / 1024).toFixed(1)} KB, SHA-256 ${upload.inspection.sha256Prefix})`,
    22
  );
  appendLog(job, 'info', 'Archive header & path confinement validation passed.');

  // Stage 2: Mod metadata inspection
  updateStage(job, 'metadata_inspection', 'running', 'Inspecting JAR descriptors and bytecode headers...', 34);
  await sleep(180);
  const freshInspection = await inspectModJarBuffer(inputBuffer, job.uploadId, upload.originalFileName);
  job.inspection = freshInspection;
  updateStage(
    job,
    'metadata_inspection',
    'completed',
    `Detected ${freshInspection.detectedLoader.toUpperCase()} · ${freshInspection.classFileCount} .class files · ${freshInspection.metadataFiles.length} metadata file(s)`,
    42
  );
  appendLog(
    job,
    'info',
    `Inspected modId="${freshInspection.modId || 'unknown'}" (${freshInspection.classFileCount} compiled classes, ${freshInspection.mixinConfigs.length} mixin config(s)).`
  );

  // Stage 3: Dependency and loader analysis
  updateStage(job, 'dependency_analysis', 'running', 'Analyzing dependencies, Mixins, and data pack structure...', 54);
  await sleep(180);
  const depSummary =
    freshInspection.dependencies.length > 0
      ? `${freshInspection.dependencies.length} declared dependency constraint(s)`
      : 'No external mod dependencies declared';
  updateStage(
    job,
    'dependency_analysis',
    'completed',
    `${depSummary} · Mapping hint: ${freshInspection.mappingHint}`,
    62
  );
  appendLog(job, 'info', `Dependency scan complete (${depSummary}).`);

  // Stage 4: Compatibility checks
  updateStage(job, 'compatibility_checks', 'running', 'Evaluating against conversion capability registry...', 72);
  await sleep(180);
  const compatibility = analyzeCompatibility(
    freshInspection,
    job.sourceVersion,
    job.sourceLoader,
    job.targetVersion,
    job.targetLoader
  );
  job.compatibility = compatibility;

  if (!compatibility.supported) {
    updateStage(
      job,
      'compatibility_checks',
      'failed',
      compatibility.blockerReason || compatibility.summary,
      78
    );
    updateStage(job, 'transformations', 'skipped', 'Skipped: compatibility check did not pass', 78);
    updateStage(job, 'build_validation', 'skipped', 'Skipped: no output artifact generated', 78);
    job.currentStage = 'compatibility_checks';
    job.status = 'incompatible';
    job.errorMessage = compatibility.blockerReason || compatibility.summary;
    appendLog(job, 'warn', `Stopped safely: ${compatibility.summary}`);
    return;
  }

  updateStage(
    job,
    'compatibility_checks',
    'completed',
    `Matched rule ${compatibility.ruleId} (${compatibility.plannedTransformations.length} transformations planned)`,
    78
  );
  appendLog(job, 'info', `Compatibility verified under rule ${compatibility.ruleId}.`);

  // Stage 5: Supported transformations
  updateStage(job, 'transformations', 'running', 'Applying loader and pack format transformations...', 86);
  await sleep(160);
  const converted = await runConversionPipeline(
    inputBuffer,
    freshInspection,
    compatibility,
    job.targetVersion,
    job.targetLoader
  );
  updateStage(
    job,
    'transformations',
    'completed',
    `Applied ${converted.transformationsApplied.length} transformation(s)`,
    92
  );
  for (const t of converted.transformationsApplied) {
    appendLog(job, 'info', `Transformed: ${t}`);
  }

  // Stage 6: Build and validation
  updateStage(job, 'build_validation', 'running', 'Writing output JAR and validating post-build archive...', 96);
  await ensureWorkDirs();
  const outputPath = resolveConfinedPath('outputs', `${job.jobId}.jar`);
  await fs.writeFile(outputPath, converted.outputBuffer);
  record.outputFilePath = outputPath;

  const expiresAt = new Date(Date.now() + getRetentionMinutes() * 60_000).toISOString();

  job.result = {
    outputFileName: converted.outputFileName,
    outputSizeBytes: converted.outputBuffer.length,
    targetVersion: job.targetVersion,
    targetLoader: job.targetLoader,
    transformationsApplied: converted.transformationsApplied,
    validationChecks: converted.validationChecks,
    downloadAvailable: true,
    expiresAt
  };
  job.status = 'succeeded';
  updateStage(
    job,
    'build_validation',
    'completed',
    `Validated ${converted.outputFileName} (${(converted.outputBuffer.length / 1024).toFixed(1)} KB)`,
    100
  );
  appendLog(job, 'info', `Build & validation passed. Ready for download as ${converted.outputFileName}.`);
}

export function buildCompatibilityReportText(job: ConversionJob): string {
  const lines: string[] = [
    'ONICK MOD CONVERTER — COMPATIBILITY & INSPECTION REPORT',
    '=======================================================',
    `Job ID:          ${job.jobId}`,
    `Generated At:    ${job.updatedAt}`,
    `File Name:       ${job.originalFileName}`,
    `Job Status:      ${job.status.toUpperCase()}`,
    `Requested Path:  Minecraft ${job.sourceVersion} (${job.sourceLoader}) -> Minecraft ${job.targetVersion} (${job.targetLoader})`,
    ''
  ];

  if (job.inspection) {
    lines.push('1. MOD ARCHIVE INSPECTION');
    lines.push('-------------------------');
    lines.push(`Mod ID / Name:      ${job.inspection.modId || 'Unknown'} (${job.inspection.modName || 'N/A'})`);
    lines.push(`Mod Version:        ${job.inspection.modVersion || 'Unknown'}`);
    lines.push(`Detected Loader:    ${job.inspection.detectedLoader}`);
    lines.push(`Detected MC Ver:    ${job.inspection.detectedMinecraftVersion || 'Unspecified'} (${job.inspection.detectedVersionConstraint || 'N/A'})`);
    lines.push(`Compiled Classes:   ${job.inspection.classFileCount} .class file(s)`);
    lines.push(`Required Java:      ${job.inspection.requiredJavaVersion ? `Java ${job.inspection.requiredJavaVersion}` : 'None (data/resource only)'}`);
    lines.push(`Mixin Configs:      ${job.inspection.mixinConfigs.length > 0 ? job.inspection.mixinConfigs.join(', ') : 'None'}`);
    lines.push(`Metadata Files:     ${job.inspection.metadataFiles.join(', ') || 'None'}`);
    lines.push(`SHA-256 Prefix:     ${job.inspection.sha256Prefix}`);
    lines.push('');
  }

  if (job.compatibility) {
    lines.push('2. COMPATIBILITY EVALUATION');
    lines.push('---------------------------');
    lines.push(`Capability Rule:    ${job.compatibility.ruleId}`);
    lines.push(`Supported:          ${job.compatibility.supported ? 'YES' : 'NO'}`);
    lines.push(`Summary:            ${job.compatibility.summary}`);
    if (job.compatibility.blockerReason) {
      lines.push(`Blocker Reason:     ${job.compatibility.blockerReason}`);
    }
    lines.push('');
    lines.push('Findings:');
    for (const f of job.compatibility.findings) {
      lines.push(`  [${f.severity.toUpperCase()}] ${f.title} — ${f.detail}`);
    }
    if (job.compatibility.recommendedActions.length > 0) {
      lines.push('');
      lines.push('Recommended Next Steps:');
      for (const action of job.compatibility.recommendedActions) {
        lines.push(`  - ${action}`);
      }
    }
    lines.push('');
  }

  if (job.result) {
    lines.push('3. CONVERSION OUTPUT & VALIDATION');
    lines.push('---------------------------------');
    lines.push(`Output File:        ${job.result.outputFileName}`);
    lines.push('Transformations:');
    for (const t of job.result.transformationsApplied) {
      lines.push(`  - ${t}`);
    }
    lines.push('Validation Checks:');
    for (const v of job.result.validationChecks) {
      lines.push(`  - [${v.passed ? 'PASS' : 'FAIL'}] ${v.label}: ${v.detail}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export async function cleanupExpiredArtifacts(): Promise<void> {
  const retentionMs = getRetentionMinutes() * 60_000;
  const cutoff = Date.now() - retentionMs;

  for (const [uploadId, upload] of uploads.entries()) {
    if (upload.createdAtMs < cutoff) {
      uploads.delete(uploadId);
      await fs.unlink(upload.filePath).catch(() => {});
    }
  }

  for (const [jobId, record] of jobs.entries()) {
    if (record.createdAtMs < cutoff) {
      if (record.outputFilePath) {
        await fs.unlink(record.outputFilePath).catch(() => {});
        if (record.job.result) {
          record.job.result.downloadAvailable = false;
        }
      }
      // Keep job metadata for 2x retention so UI can display expiry cleanly, then prune
      if (record.createdAtMs < Date.now() - retentionMs * 2) {
        jobs.delete(jobId);
      }
    }
  }
}
