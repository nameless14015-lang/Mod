import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileArchive,
  FolderArchive,
  Hammer,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
  XCircle
} from 'lucide-react';
import { LoaderIcon } from '../components/OnickLogo.tsx';
import { VersionSelector } from '../components/VersionSelector.tsx';
import type { MinecraftVersionInfo, ModLoader } from '../types/mod.ts';

interface CompilerEnvStatus {
  javaAvailable: boolean;
  availableJdks: { version: number; home: string }[];
  gradleSupported: boolean;
  dataPackPackagingSupported: boolean;
  runtimeNote: string;
}

interface SourceZipInspection {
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

interface CompileJob {
  jobId: string;
  uploadId: string;
  originalFileName: string;
  targetLoader: ModLoader;
  targetVersion: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  progressPercent: number;
  stageLabel: string;
  logs: { timestamp: string; level: 'info' | 'warn' | 'error'; message: string }[];
  inspection: SourceZipInspection;
  outputFileName?: string;
  outputSizeBytes?: number;
  errorMessage?: string;
}

interface CompilerPageProps {
  versions: MinecraftVersionInfo[];
}

const LOADERS: { id: ModLoader; label: string }[] = [
  { id: 'fabric', label: 'Fabric' },
  { id: 'forge', label: 'Forge' },
  { id: 'neoforge', label: 'NeoForge' }
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CompilerPage: React.FC<CompilerPageProps> = ({ versions }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<number | null>(null);

  const [envStatus, setEnvStatus] = useState<CompilerEnvStatus | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inspection, setInspection] = useState<SourceZipInspection | null>(null);
  const [targetLoader, setTargetLoader] = useState<ModLoader>('fabric');
  const [targetVersion, setTargetVersion] = useState('1.21.4');

  const [job, setJob] = useState<CompileJob | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    fetch('/api/compiler/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.status) setEnvStatus(data.status as CompilerEnvStatus);
      })
      .catch(() => {});

    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, []);

  const uploadZip = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setError('Please select a valid .zip source archive.');
      return;
    }
    if (file.size === 0) {
      setError('The selected .zip file is empty.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('Archive exceeds the 50 MB upload limit.');
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('sourceZip', file);
      const res = await fetch('/api/compiler/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload source zip.');
      const insp = data.inspection as SourceZipInspection;
      setInspection(insp);
      setJob(null);
      if (insp.detectedLoader !== 'unknown') {
        setTargetLoader(insp.detectedLoader);
      }
      if (insp.detectedMinecraftVersion && versions.some((v) => v.id === insp.detectedMinecraftVersion)) {
        setTargetVersion(insp.detectedMinecraftVersion);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const resetAll = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    setInspection(null);
    setJob(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const startCompile = async () => {
    if (!inspection) return;
    setError(null);
    setIsStarting(true);

    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }

    try {
      const res = await fetch('/api/compiler/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId: inspection.uploadId,
          targetLoader,
          targetVersion
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to start compile job.');

      const created = data.job as CompileJob;
      setJob(created);

      const poll = async () => {
        try {
          const r = await fetch(`/api/compiler/jobs/${created.jobId}`);
          if (!r.ok) return;
          const d = await r.json();
          const updated = d.job as CompileJob;
          setJob(updated);
          if (updated.status === 'succeeded' || updated.status === 'failed') {
            if (pollRef.current !== null) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
          }
        } catch {
          // Retry next tick
        }
      };

      pollRef.current = window.setInterval(poll, 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start compile.');
    } finally {
      setIsStarting(false);
    }
  };

  const isRunning = job?.status === 'queued' || job?.status === 'running';

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
            Mod Source Compiler (.zip &rarr; .jar)
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
            Upload a Minecraft mod source <span className="font-mono text-cyan-200">.zip</span>{' '}
            (Gradle project or data/resource pack) to inspect it and compile a playable{' '}
            <span className="font-mono text-cyan-200">.jar</span> mod file.
          </p>
        </div>

        <a
          href="/api/project/export"
          className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25"
        >
          <FolderArchive className="h-4 w-4" />
          <span>Download Complete Project (.zip)</span>
        </a>
      </div>

      {/* Live Runtime Status Banner */}
      {envStatus && (
        <div
          className={`mb-6 flex items-start gap-3 rounded-2xl border p-4 text-sm ${
            envStatus.javaAvailable
              ? 'border-emerald-400/35 bg-emerald-950/20 text-emerald-100'
              : 'border-amber-400/35 bg-amber-950/20 text-amber-100'
          }`}
        >
          {envStatus.javaAvailable ? (
            <Cpu className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          )}
          <div className="min-w-0 flex-1">
            <div className="font-semibold">
              {envStatus.javaAvailable
                ? 'Live Java & Gradle Compiler Active'
                : 'Preview Runtime (No Java JDK Installed Here)'}
            </div>
            <p className="mt-1 text-xs leading-relaxed opacity-90">{envStatus.runtimeNote}</p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3.5 text-sm text-rose-200"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>{error}</div>
        </div>
      )}

      {/* Upload Source .zip */}
      <section className="onick-panel-accent rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Step 1. Upload Mod Source (.zip)
            </h2>
            <p className="text-xs text-slate-400">
              Supports GitHub source .zip downloads, Gradle mod projects (build.gradle + src/), or data/resource .zip packs.
            </p>
          </div>
          {inspection && (
            <button
              type="button"
              disabled={isRunning}
              onClick={resetAll}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:border-rose-400/60 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove</span>
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void uploadZip(f);
          }}
        />

        {!inspection ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void uploadZip(f);
            }}
            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              isDragging
                ? 'border-cyan-300 bg-cyan-500/15'
                : 'border-cyan-400/30 bg-[#06091A]/75 hover:border-cyan-400/55'
            }`}
          >
            {isUploading ? (
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-10 w-10 animate-spin text-cyan-300" />
                <p className="font-display text-base font-semibold text-white">
                  Inspecting source archive...
                </p>
              </div>
            ) : (
              <>
                <UploadCloud className="h-11 w-11 text-cyan-300" />
                <p className="mt-3 font-display text-base font-bold text-white">
                  Drag and drop your mod source .zip here
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Accepts .zip source archives up to 50 MB
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="onick-cta-button mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white"
                >
                  <UploadCloud className="h-4 w-4" />
                  <span>UPLOAD SOURCE .ZIP</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/15 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <FileArchive className="h-7 w-7 shrink-0 text-cyan-300" />
                  <div className="min-w-0">
                    <div className="truncate font-mono text-sm font-semibold text-white">
                      {inspection.originalFileName}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-300">
                      {formatBytes(inspection.fileSizeBytes)} · {inspection.entryCount} entries ·{' '}
                      {inspection.projectType === 'gradle_java'
                        ? `Java Gradle Project (${inspection.javaFileCount} source files)`
                        : inspection.projectType === 'datapack_resource_zip'
                          ? 'Data / Resource Pack .zip'
                          : 'Unrecognized archive structure'}
                    </div>
                  </div>
                </div>
                <div className="font-mono text-xs text-cyan-200">
                  JDK {inspection.requiredJavaVersion} · {inspection.detectedLoader.toUpperCase()} ·{' '}
                  {inspection.detectedMinecraftVersion || 'Unspecified MC'}
                </div>
              </div>

              {inspection.warnings.length > 0 && (
                <div className="mt-3 border-t border-white/10 pt-2.5 text-xs text-amber-300">
                  {inspection.warnings.join(' ')}
                </div>
              )}
            </div>

            {inspection.projectType === 'datapack_resource_zip' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <VersionSelector
                  id="compile-target-version"
                  label="Target Minecraft Version"
                  versions={versions}
                  value={targetVersion}
                  onChange={setTargetVersion}
                  disabled={isRunning}
                />
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Target Mod Loader
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {LOADERS.map((loader) => (
                      <button
                        key={loader.id}
                        type="button"
                        disabled={isRunning}
                        onClick={() => setTargetLoader(loader.id)}
                        className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          targetLoader === loader.id
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                            : 'border-white/10 bg-[#070A1B] text-slate-300'
                        }`}
                      >
                        <LoaderIcon loader={loader.id} className="h-4 w-4" />
                        <span>{loader.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-400">
                {inspection.projectType === 'gradle_java'
                  ? 'Runs ./gradlew build inside an isolated temporary directory.'
                  : 'Packages data/ and assets/ with a valid loader descriptor into a .jar mod.'}
              </div>

              <button
                type="button"
                disabled={isRunning || isStarting}
                onClick={() => void startCompile()}
                className="onick-cta-button inline-flex min-h-[46px] items-center gap-2 rounded-xl px-6 py-3 font-display text-sm font-bold text-white disabled:opacity-60"
              >
                {isRunning || isStarting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>COMPILING...</span>
                  </>
                ) : (
                  <>
                    <Hammer className="h-4 w-4" />
                    <span>COMPILE TO .JAR</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Compile Progress & Result */}
      {job && (
        <section className="mt-6 onick-panel rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">{job.stageLabel}</h2>
              <p className="text-xs text-slate-400">
                Status: <span className="font-mono text-cyan-200">{job.status.toUpperCase()}</span>
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-cyan-300">
              {job.progressPercent}%
            </span>
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
            <div
              className={`h-full transition-all duration-300 ${
                job.status === 'succeeded'
                  ? 'bg-emerald-400'
                  : job.status === 'failed'
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-cyan-400 to-fuchsia-500'
              }`}
              style={{ width: `${job.progressPercent}%` }}
            />
          </div>

          {/* Live Logs */}
          <div className="mt-4 max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-[#050714] p-3.5 font-mono text-[11px]">
            {job.logs.map((l, idx) => (
              <div
                key={idx}
                className={
                  l.level === 'error'
                    ? 'text-rose-300'
                    : l.level === 'warn'
                      ? 'text-amber-300'
                      : 'text-slate-300'
                }
              >
                {l.message}
              </div>
            ))}
          </div>

          {job.status === 'succeeded' && job.outputFileName && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-400/35 bg-emerald-950/20 p-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                <div>
                  <div className="font-mono text-sm font-bold text-white">{job.outputFileName}</div>
                  <div className="text-xs text-emerald-200/80">
                    {job.outputSizeBytes ? formatBytes(job.outputSizeBytes) : ''} · Ready for Minecraft
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href={`/api/compiler/jobs/${job.jobId}/download`}
                  className="onick-cta-button inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white"
                >
                  <Download className="h-4 w-4" />
                  <span>DOWNLOAD COMPILED .JAR</span>
                </a>
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>New Build</span>
                </button>
              </div>
            </div>
          )}

          {job.status === 'failed' && job.errorMessage && (
            <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-950/25 p-4 text-xs leading-relaxed text-rose-200">
              {job.errorMessage}
            </div>
          )}
        </section>
      )}

      {/* Simple Export & Railway Setup Guide */}
      <section className="mt-8 onick-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              How to Enable Full Java Compilation on Your Own Link (Railway)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              This project already includes a pre-configured <span className="font-mono text-cyan-200">Dockerfile</span> with Node 22 + Java 17 + Java 21.
            </p>
          </div>
          <a
            href="/api/project/export"
            className="onick-cta-button inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-5 py-2 text-xs font-bold text-white"
          >
            <Download className="h-4 w-4" />
            <span>Download Project ZIP</span>
          </a>
        </div>

        <ol className="mt-5 grid grid-cols-1 gap-3 text-xs text-slate-300 md:grid-cols-4">
          <li className="rounded-xl border border-white/10 bg-[#060919] p-4">
            <div className="font-semibold text-cyan-300">1. Download ZIP</div>
            <p className="mt-1.5 leading-relaxed">
              Click <strong>Download Project ZIP</strong> above (or AI Studio&apos;s export button) and unzip it on your device.
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-[#060919] p-4">
            <div className="font-semibold text-cyan-300">2. Upload to GitHub</div>
            <p className="mt-1.5 leading-relaxed">
              Create a new repository on GitHub.com and upload all files from the unzipped folder.
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-[#060919] p-4">
            <div className="font-semibold text-cyan-300">3. Deploy on Railway</div>
            <p className="mt-1.5 leading-relaxed">
              Log in to Railway.app with GitHub &rarr; <strong>New Project</strong> &rarr; <strong>Deploy from GitHub repo</strong> and select your repo.
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-[#060919] p-4">
            <div className="font-semibold text-cyan-300">4. Generate Domain</div>
            <p className="mt-1.5 leading-relaxed">
              In Railway Settings &rarr; Networking &rarr; <strong>Generate Domain</strong>. Your live compiler link is ready!
            </p>
          </li>
        </ol>
      </section>
    </main>
  );
};
