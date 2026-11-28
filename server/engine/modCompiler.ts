import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import JSZip from 'jszip';
import type { ModLoader } from '../../src/types/mod.ts';

const execFileAsync = promisify(execFile);

const COMPILER_WORK_DIR = path.resolve(os.tmpdir(), 'onick-mod-compiler');
const MAX_ZIP_ENTRIES = 20000;
const MAX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024;
const COMPILE_TIMEOUT_MS = 8 * 60_000; // 8 minutes

export interface JdkInfo {
  version: number;
  home: string;
}

export interface CompilerEnvironmentStatus {
  javaAvailable: boolean;
  availableJdks: JdkInfo[];
  gradleSupported: boolean;
  dataPackPackagingSupported: boolean;
  runtimeNote: string;
}

export interface SourceZipInspection {
  uploadId: string;
  originalFileName: string;
  fileSizeBytes: number;
  projectType: 'gradle_java' | 'datapack_resource_zip' | 'unknown';
  nestedRootDir: string | null;
  detectedLoader: ModLoader | 'unknown';
  detectedMinecraftVersion: string | null;
  modId: string | null;
  modName: string | null;
  modVersion: string | null;
  requiredJavaVersion: number;
  hasGradleWrapper: boolean;
  hasBuildGradle: boolean;
  javaFileCount: number;
  entryCount: number;
  warnings: string[];
}

export interface CompileJobLog {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface CompileJob {
  jobId: string;
  uploadId: string;
  originalFileName: string;
  targetLoader: ModLoader;
  targetVersion: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  progressPercent: number;
  stageLabel: string;
  logs: CompileJobLog[];
  inspection: SourceZipInspection;
  outputFileName?: string;
  outputSizeBytes?: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredSourceUpload {
  uploadId: string;
  filePath: string;
  inspection: SourceZipInspection;
  createdAtMs: number;
}

interface StoredCompileJob {
  job: CompileJob;
  outputFilePath?: string;
  createdAtMs: number;
}

const sourceUploads = new Map<string, StoredSourceUpload>();
const compileJobs = new Map<string, StoredCompileJob>();

function isUnsafeZipPath(entryName: string): boolean {
  if (entryName.includes('\0')) return true;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return true;
  const segments = entryName.replace(/\\/g, '/').split('/');
  return segments.some((s) => s === '..');
}

function resolveConfined(baseDir: string, ...parts: string[]): string {
  const resolved = path.resolve(baseDir, ...parts);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Path traversal blocked.');
  }
  return resolved;
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function detectCompilerEnvironment(): Promise<CompilerEnvironmentStatus> {
  const jdks: JdkInfo[] = [];

  const candidateDirs: Array<{ version: number; envKey: string; paths: string[] }> = [
    {
      version: 21,
      envKey: 'JAVA_21_HOME',
      paths: ['/opt/jdks/jdk-21', '/usr/lib/jvm/java-21-openjdk-amd64', '/usr/lib/jvm/java-21-openjdk-arm64']
    },
    {
      version: 17,
      envKey: 'JAVA_17_HOME',
      paths: ['/opt/jdks/jdk-17', '/usr/lib/jvm/java-17-openjdk-amd64', '/usr/lib/jvm/java-17-openjdk-arm64']
    }
  ];

  for (const cand of candidateDirs) {
    const envPath = process.env[cand.envKey];
    const allPaths = envPath ? [envPath, ...cand.paths] : cand.paths;
    for (const p of allPaths) {
      if (await pathExists(path.join(p, 'bin', 'javac'))) {
        jdks.push({ version: cand.version, home: p });
        break;
      }
    }
  }

  // Also check system PATH java/javac if not already detected
  if (jdks.length === 0) {
    try {
      const { stdout, stderr } = await execFileAsync('javac', ['-version'], { timeout: 3000 });
      const output = `${stdout} ${stderr}`;
      const match = output.match(/(\d+)(?:\.\d+)?/);
      const major = match ? Number.parseInt(match[1], 10) : 17;
      const javaHome = process.env.JAVA_HOME || '';
      if (javaHome) {
        jdks.push({ version: major, home: javaHome });
      } else {
        jdks.push({ version: major, home: '' });
      }
    } catch {
      // No javac in PATH
    }
  }

  const javaAvailable = jdks.length > 0;
  return {
    javaAvailable,
    availableJdks: jdks,
    gradleSupported: javaAvailable,
    dataPackPackagingSupported: true,
    runtimeNote: javaAvailable
      ? `Java compiler ready (${jdks.map((j) => `JDK ${j.version}`).join(', ')}). Gradle source builds are enabled.`
      : 'Java JDK is not installed in this preview environment. Deploy this project to Railway using the included Dockerfile to enable live Gradle (.java) builds. Data/Resource pack .zips can still be packaged here.'
  };
}

function parseGradleProperties(content: string): Record<string, string> {
  const props: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const eq = line.indexOf('=');
    if (eq > 0) {
      props[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
  }
  return props;
}

export async function inspectAndRegisterSourceZip(
  buffer: Buffer,
  originalFileName: string
): Promise<SourceZipInspection> {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Invalid .zip file header. Please upload a valid .zip archive.');
  }

  const zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  const entryNames = Object.keys(zip.files);
  if (entryNames.length === 0) {
    throw new Error('The uploaded .zip archive is empty.');
  }
  if (entryNames.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Archive has too many files (${entryNames.length} > ${MAX_ZIP_ENTRIES}).`);
  }

  let totalBytes = 0;
  for (const name of entryNames) {
    if (isUnsafeZipPath(name)) {
      throw new Error('Security error: archive contains an unsafe file path.');
    }
    const internalData = (zip.files[name] as unknown as { _data?: { uncompressedSize?: number } })._data;
    if (internalData && typeof internalData.uncompressedSize === 'number') {
      totalBytes += internalData.uncompressedSize;
      if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
        throw new Error('Archive exceeds maximum safe uncompressed size (300 MB).');
      }
    }
  }

  // Detect if GitHub/user wrapped everything inside a single top-level directory
  const topSegments = new Set(
    entryNames
      .filter((n) => !n.startsWith('__MACOSX/'))
      .map((n) => n.split('/')[0])
      .filter(Boolean)
  );
  let prefix = '';
  let nestedRootDir: string | null = null;
  if (topSegments.size === 1) {
    const onlyTop = Array.from(topSegments)[0];
    if (
      zip.file(`${onlyTop}/build.gradle`) ||
      zip.file(`${onlyTop}/build.gradle.kts`) ||
      zip.file(`${onlyTop}/pack.mcmeta`) ||
      zip.file(`${onlyTop}/src/main/java`) !== null ||
      entryNames.some((n) => n.startsWith(`${onlyTop}/src/`))
    ) {
      prefix = `${onlyTop}/`;
      nestedRootDir = onlyTop;
    }
  }

  const getFile = (rel: string) => zip.file(`${prefix}${rel}`);

  const hasBuildGradle = Boolean(getFile('build.gradle') || getFile('build.gradle.kts'));
  const hasGradleWrapper = Boolean(getFile('gradlew'));
  let javaFileCount = 0;
  let hasDataOrAssets = false;
  for (const name of entryNames) {
    if (zip.files[name].dir) continue;
    const rel = prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name;
    const lower = rel.toLowerCase();
    if (lower.endsWith('.java') || lower.endsWith('.kt')) javaFileCount += 1;
    if (lower.startsWith('data/') || lower.startsWith('assets/') || lower === 'pack.mcmeta') {
      hasDataOrAssets = true;
    }
  }

  let detectedLoader: ModLoader | 'unknown' = 'unknown';
  let detectedMinecraftVersion: string | null = null;
  let modId: string | null = null;
  let modName: string | null = null;
  let modVersion: string | null = null;
  let requiredJavaVersion = 21;
  const warnings: string[] = [];

  const gradlePropsFile = getFile('gradle.properties');
  if (gradlePropsFile) {
    const props = parseGradleProperties(await gradlePropsFile.async('string'));
    const mc = props.minecraft_version || props.mc_version || props.minecraftVersion;
    if (mc) {
      const m = mc.match(/1\.\d+(?:\.\d+)?/);
      if (m) detectedMinecraftVersion = m[0];
    }
    if (props.mod_id || props.modid) modId = props.mod_id || props.modid;
    if (props.mod_name) modName = props.mod_name;
    if (props.mod_version) modVersion = props.mod_version;
    if (props.fabric_version || props.loader_version) detectedLoader = 'fabric';
    if (props.neo_version || props.neoforge_version) detectedLoader = 'neoforge';
    if (props.forge_version) detectedLoader = 'forge';
  }

  const buildGradleFile = getFile('build.gradle') || getFile('build.gradle.kts');
  if (buildGradleFile) {
    const bgText = await buildGradleFile.async('string');
    if (bgText.includes('fabric-loom') || bgText.includes('net.fabricmc')) {
      detectedLoader = 'fabric';
    } else if (bgText.includes('net.neoforged') || bgText.includes('neoforge')) {
      detectedLoader = 'neoforge';
    } else if (bgText.includes('net.minecraftforge')) {
      detectedLoader = 'forge';
    }
    const javaMatch = bgText.match(/VERSION_(\d+)|JavaLanguageVersion\.of\((\d+)\)/);
    if (javaMatch) {
      requiredJavaVersion = Number.parseInt(javaMatch[1] || javaMatch[2], 10);
    }
  }

  if (!detectedMinecraftVersion || requiredJavaVersion === 21) {
    if (detectedMinecraftVersion) {
      const num = Number.parseFloat(detectedMinecraftVersion.replace(/^1\./, ''));
      if (num < 17) requiredJavaVersion = 8;
      else if (num < 20.5) requiredJavaVersion = 17;
      else requiredJavaVersion = 21;
    }
  }

  const fabricRes = getFile('src/main/resources/fabric.mod.json');
  if (fabricRes) {
    try {
      const json = JSON.parse(await fabricRes.async('string')) as Record<string, unknown>;
      detectedLoader = 'fabric';
      if (typeof json.id === 'string') modId = json.id;
      if (typeof json.name === 'string') modName = json.name;
      if (typeof json.version === 'string' && !json.version.includes('${')) modVersion = json.version;
    } catch {
      // Ignore template JSON errors
    }
  }

  let projectType: SourceZipInspection['projectType'] = 'unknown';
  if (hasBuildGradle || javaFileCount > 0) {
    projectType = 'gradle_java';
    if (!hasBuildGradle) {
      warnings.push('Java source files detected without build.gradle—a valid Gradle build script is required to compile.');
    }
    if (!hasGradleWrapper) {
      warnings.push('No gradlew wrapper found inside zip; compile will require system Gradle if available.');
    }
  } else if (hasDataOrAssets) {
    projectType = 'datapack_resource_zip';
  } else {
    warnings.push('Could not identify build.gradle, Java sources, or Minecraft data/assets inside this zip.');
  }

  await fs.mkdir(path.resolve(COMPILER_WORK_DIR, 'uploads'), { recursive: true });
  await fs.mkdir(path.resolve(COMPILER_WORK_DIR, 'outputs'), { recursive: true });

  const uploadId = crypto.randomUUID();
  const safeName = path.basename(originalFileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = resolveConfined(COMPILER_WORK_DIR, 'uploads', `${uploadId}.zip`);
  await fs.writeFile(filePath, buffer);

  const inspection: SourceZipInspection = {
    uploadId,
    originalFileName: safeName,
    fileSizeBytes: buffer.length,
    projectType,
    nestedRootDir,
    detectedLoader,
    detectedMinecraftVersion,
    modId,
    modName,
    modVersion,
    requiredJavaVersion,
    hasGradleWrapper,
    hasBuildGradle,
    javaFileCount,
    entryCount: entryNames.length,
    warnings
  };

  sourceUploads.set(uploadId, {
    uploadId,
    filePath,
    inspection,
    createdAtMs: Date.now()
  });

  return inspection;
}

export function startCompileJob(params: {
  uploadId: string;
  targetLoader: ModLoader;
  targetVersion: string;
}): CompileJob {
  const upload = sourceUploads.get(params.uploadId);
  if (!upload) {
    throw new Error('Uploaded source .zip expired or not found. Please upload it again.');
  }

  const jobId = crypto.randomUUID();
  const now = new Date().toISOString();
  const job: CompileJob = {
    jobId,
    uploadId: params.uploadId,
    originalFileName: upload.inspection.originalFileName,
    targetLoader: params.targetLoader,
    targetVersion: params.targetVersion,
    status: 'queued',
    progressPercent: 5,
    stageLabel: 'Queued for compilation',
    logs: [
      {
        timestamp: now,
        level: 'info',
        message: `Queued compile job for ${upload.inspection.originalFileName} (${upload.inspection.projectType})`
      }
    ],
    inspection: upload.inspection,
    createdAt: now,
    updatedAt: now
  };

  compileJobs.set(jobId, { job, createdAtMs: Date.now() });
  void executeCompileJob(jobId);
  return job;
}

export function getCompileJobRecord(jobId: string): StoredCompileJob | undefined {
  return compileJobs.get(jobId);
}

function addCompileLog(job: CompileJob, level: CompileJobLog['level'], message: string): void {
  job.updatedAt = new Date().toISOString();
  job.logs.push({
    timestamp: job.updatedAt,
    level,
    message: message.slice(0, 400)
  });
  if (job.logs.length > 200) {
    job.logs.shift();
  }
}

async function executeCompileJob(jobId: string): Promise<void> {
  const record = compileJobs.get(jobId);
  if (!record) return;
  const { job } = record;
  const upload = sourceUploads.get(job.uploadId);
  if (!upload) {
    job.status = 'failed';
    job.errorMessage = 'Source .zip upload expired.';
    return;
  }

  job.status = 'running';
  job.progressPercent = 15;
  job.stageLabel = 'Reading source archive';

  const jobWorkspace = resolveConfined(COMPILER_WORK_DIR, 'builds', jobId);
  try {
    const zipBuffer = await fs.readFile(upload.filePath);

    // Path A: Pure Data/Resource .zip -> package directly as valid .jar mod (works everywhere!)
    if (job.inspection.projectType === 'datapack_resource_zip') {
      job.stageLabel = 'Packaging data/resource pack into Minecraft .jar mod';
      job.progressPercent = 60;
      const outZip = new JSZip();
      const srcZip = await JSZip.loadAsync(zipBuffer);
      const prefix = job.inspection.nestedRootDir ? `${job.inspection.nestedRootDir}/` : '';

      for (const entryName of Object.keys(srcZip.files)) {
        const entry = srcZip.files[entryName];
        if (entry.dir) continue;
        const rel = prefix && entryName.startsWith(prefix) ? entryName.slice(prefix.length) : entryName;
        if (!rel || rel.startsWith('__MACOSX/')) continue;
        outZip.file(rel, await entry.async('nodebuffer'));
      }

      const baseId = (job.inspection.modId || job.originalFileName.replace(/\.zip$/i, ''))
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/^[^a-z]+/, 'onick_');

      if (job.targetLoader === 'fabric') {
        outZip.file(
          'fabric.mod.json',
          JSON.stringify(
            {
              schemaVersion: 1,
              id: baseId,
              version: job.inspection.modVersion || '1.0.0',
              name: job.inspection.modName || baseId,
              environment: '*',
              depends: { minecraft: `~${job.targetVersion}` }
            },
            null,
            2
          ) + '\n'
        );
      } else {
        const tomlPath =
          job.targetLoader === 'neoforge' && Number.parseFloat(job.targetVersion.replace(/^1\./, '')) >= 20.5
            ? 'META-INF/neoforge.mods.toml'
            : 'META-INF/mods.toml';
        outZip.file(
          tomlPath,
          `modLoader="lowcodefml"\nloaderVersion="[1,)"\nlicense="All Rights Reserved"\n\n[[mods]]\nmodId="${baseId}"\nversion="${job.inspection.modVersion || '1.0.0'}"\ndisplayName="${job.inspection.modName || baseId}"\n`
        );
      }

      const outBuf = await outZip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      const outFileName = `${baseId}-${job.targetVersion}-${job.targetLoader}.jar`;
      const outPath = resolveConfined(COMPILER_WORK_DIR, 'outputs', `${jobId}.jar`);
      await fs.writeFile(outPath, outBuf);
      record.outputFilePath = outPath;
      job.outputFileName = outFileName;
      job.outputSizeBytes = outBuf.length;
      job.progressPercent = 100;
      job.stageLabel = 'Packaged valid .jar mod';
      job.status = 'succeeded';
      addCompileLog(job, 'info', `Packaged ${outFileName} (${(outBuf.length / 1024).toFixed(1)} KB).`);
      return;
    }

    // Path B: Gradle / Java mod source .zip
    const envStatus = await detectCompilerEnvironment();
    if (!envStatus.javaAvailable) {
      job.status = 'failed';
      job.progressPercent = 25;
      job.stageLabel = 'Java JDK unavailable in preview runtime';
      job.errorMessage =
        'Cannot compile Java source code in this preview environment because Java JDK is not installed here. Export this project and deploy it to Railway using the included Dockerfile to enable live Gradle (.zip -> .jar) builds.';
      addCompileLog(job, 'error', job.errorMessage);
      return;
    }

    if (!job.inspection.hasBuildGradle) {
      throw new Error('Missing build.gradle or build.gradle.kts in the uploaded source .zip.');
    }

    job.stageLabel = 'Extracting source archive safely';
    job.progressPercent = 30;
    await fs.mkdir(jobWorkspace, { recursive: true });
    const srcZip = await JSZip.loadAsync(zipBuffer);
    for (const entryName of Object.keys(srcZip.files)) {
      if (isUnsafeZipPath(entryName)) {
        throw new Error('Blocked unsafe entry path during extraction.');
      }
      const entry = srcZip.files[entryName];
      const destPath = resolveConfined(jobWorkspace, entryName);
      if (entry.dir) {
        await fs.mkdir(destPath, { recursive: true });
      } else {
        await fs.mkdir(path.dirname(destPath), { recursive: true });
        await fs.writeFile(destPath, await entry.async('nodebuffer'));
      }
    }

    const projectRoot = job.inspection.nestedRootDir
      ? resolveConfined(jobWorkspace, job.inspection.nestedRootDir)
      : jobWorkspace;

    const gradlewPath = path.join(projectRoot, 'gradlew');
    const hasWrapper = await pathExists(gradlewPath);
    if (hasWrapper) {
      await fs.chmod(gradlewPath, 0o755);
    }

    const chosenJdk =
      envStatus.availableJdks.find((j) => j.version === job.inspection.requiredJavaVersion) ||
      envStatus.availableJdks[0];

    addCompileLog(
      job,
      'info',
      `Running Gradle build using ${chosenJdk ? `JDK ${chosenJdk.version}` : 'system Java'}...`
    );
    job.stageLabel = 'Compiling mod with Gradle (this may take 1–4 minutes)';
    job.progressPercent = 55;

    const gradleHome = resolveConfined(COMPILER_WORK_DIR, 'gradle-cache');
    await fs.mkdir(gradleHome, { recursive: true });

    const command = hasWrapper ? './gradlew' : 'gradle';
    const args = ['build', '--no-daemon', '--console=plain', '-Dorg.gradle.jvmargs=-Xmx1536m'];

    const childEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      HOME: process.env.HOME || os.tmpdir(),
      GRADLE_USER_HOME: gradleHome,
      ...(chosenJdk?.home ? { JAVA_HOME: chosenJdk.home } : {})
    };
    if (chosenJdk?.home) {
      childEnv.PATH = `${path.join(chosenJdk.home, 'bin')}:${childEnv.PATH || ''}`;
    }

    await new Promise<void>((resolve, reject) => {
      const proc = spawn(command, args, {
        cwd: projectRoot,
        shell: false,
        env: childEnv
      });

      const timeout = setTimeout(() => {
        proc.kill('SIGKILL');
        reject(new Error('Gradle compile exceeded the 8-minute time limit.'));
      }, COMPILE_TIMEOUT_MS);

      const handleChunk = (chunk: Buffer, level: 'info' | 'warn') => {
        const lines = chunk.toString('utf8').split(/\r?\n/);
        for (const line of lines) {
          const clean = line.replaceAll(jobWorkspace, '<workspace>').trim();
          if (clean) addCompileLog(job, level, clean);
        }
      };

      proc.stdout.on('data', (d: Buffer) => handleChunk(d, 'info'));
      proc.stderr.on('data', (d: Buffer) => handleChunk(d, 'warn'));

      proc.on('error', (err) => {
        clearTimeout(timeout);
        reject(new Error(`Failed to launch build runner: ${err.message}`));
      });

      proc.on('close', (code) => {
        clearTimeout(timeout);
        if (code === 0) resolve();
        else reject(new Error(`Gradle build failed with exit code ${code}. Check the build logs above.`));
      });
    });

    job.stageLabel = 'Collecting compiled .jar output';
    job.progressPercent = 90;

    const libsDir = path.join(projectRoot, 'build', 'libs');
    if (!(await pathExists(libsDir))) {
      throw new Error('Build completed but no build/libs directory was produced.');
    }

    const libFiles = (await fs.readdir(libsDir)).filter((f) => f.endsWith('.jar'));
    const primaryJar =
      libFiles.find(
        (f) =>
          !f.endsWith('-sources.jar') &&
          !f.endsWith('-dev.jar') &&
          !f.endsWith('-javadoc.jar') &&
          !f.endsWith('-all-dev.jar')
      ) || libFiles[0];

    if (!primaryJar) {
      throw new Error('No output .jar file found in build/libs.');
    }

    const compiledBuf = await fs.readFile(path.join(libsDir, primaryJar));
    const outPath = resolveConfined(COMPILER_WORK_DIR, 'outputs', `${jobId}.jar`);
    await fs.writeFile(outPath, compiledBuf);

    record.outputFilePath = outPath;
    job.outputFileName = primaryJar;
    job.outputSizeBytes = compiledBuf.length;
    job.progressPercent = 100;
    job.stageLabel = 'Compile succeeded';
    job.status = 'succeeded';
    addCompileLog(
      job,
      'info',
      `Compiled ${primaryJar} (${(compiledBuf.length / 1024).toFixed(1)} KB) successfully.`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected compile error.';
    job.status = 'failed';
    job.errorMessage = msg;
    job.stageLabel = 'Compile failed';
    addCompileLog(job, 'error', msg);
  } finally {
    await fs.rm(jobWorkspace, { recursive: true, force: true }).catch(() => {});
  }
}
