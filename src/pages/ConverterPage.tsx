import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  FlaskConical,
  Loader2,
  Package,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UploadCloud,
  XCircle,
  Zap
} from 'lucide-react';
import { LoaderIcon } from '../components/OnickLogo.tsx';
import { VersionSelector } from '../components/VersionSelector.tsx';
import type {
  CompatibilityAnalysis,
  ConversionJob,
  MinecraftVersionInfo,
  ModInspectionResult,
  ModLoader,
  ModrinthLookupResult
} from '../types/mod.ts';
import { saveJobToLocalHistory } from '../utils/historyStorage.ts';

interface ConverterPageProps {
  versions: MinecraftVersionInfo[];
  onHistoryUpdated?: () => void;
}

interface SampleInfo {
  id: 'sample-fabric-datapack' | 'sample-forge-compiled';
  fileName: string;
  title: string;
  subtitle: string;
  expectedOutcome: string;
}

const MAX_CLIENT_BYTES = 50 * 1024 * 1024;
const LOADERS: { id: ModLoader; label: string }[] = [
  { id: 'forge', label: 'Forge' },
  { id: 'fabric', label: 'Fabric' },
  { id: 'neoforge', label: 'NeoForge' }
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ConverterPage: React.FC<ConverterPageProps> = ({ versions, onHistoryUpdated }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [inspection, setInspection] = useState<ModInspectionResult | null>(null);
  const [sourceVersion, setSourceVersion] = useState('1.20.1');
  const [sourceLoader, setSourceLoader] = useState<ModLoader>('forge');
  const [targetVersion, setTargetVersion] = useState('1.21.4');
  const [targetLoader, setTargetLoader] = useState<ModLoader>('fabric');

  const [preflight, setPreflight] = useState<CompatibilityAnalysis | null>(null);
  const [isAnalyzingPreflight, setIsAnalyzingPreflight] = useState(false);

  const [activeJob, setActiveJob] = useState<ConversionJob | null>(null);
  const [isSubmittingJob, setIsSubmittingJob] = useState(false);
  const [modrinthLookup, setModrinthLookup] = useState<ModrinthLookupResult | null>(null);
  const [isSearchingModrinth, setIsSearchingModrinth] = useState(false);
  const [samples, setSamples] = useState<SampleInfo[]>([]);

  useEffect(() => {
    fetch('/api/samples')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.samples)) setSamples(data.samples);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const targetVersionInfo = useMemo(
    () => versions.find((v) => v.id === targetVersion) ?? null,
    [versions, targetVersion]
  );

  // Ensure targetLoader stays valid if targetVersion changes (e.g. 1.12.2 only has Forge)
  useEffect(() => {
    if (targetVersionInfo && !targetVersionInfo.availableLoaders.includes(targetLoader)) {
      setTargetLoader(targetVersionInfo.availableLoaders[0] || 'forge');
    }
  }, [targetVersionInfo, targetLoader]);

  const applyInspectionResult = useCallback(
    (insp: ModInspectionResult) => {
      setInspection(insp);
      setActiveJob(null);
      setUploadError(null);

      // Suggest detected loader (never silently assume without letting user edit)
      if (
        insp.detectedLoader === 'forge' ||
        insp.detectedLoader === 'fabric' ||
        insp.detectedLoader === 'neoforge'
      ) {
        setSourceLoader(insp.detectedLoader);
      }

      // Suggest detected Minecraft version if present in maintained catalogue
      if (insp.detectedMinecraftVersion) {
        const match = versions.find((v) => v.id === insp.detectedMinecraftVersion);
        if (match) {
          setSourceVersion(match.id);
        }
      }
      showToast(`Inspected ${insp.originalFileName} safely.`);
    },
    [versions, showToast]
  );

  const uploadFile = useCallback(
    async (file: File) => {
      setUploadError(null);
      if (!file.name.toLowerCase().endsWith('.jar')) {
        setUploadError('Invalid file type. Please select a Minecraft mod .jar file.');
        return;
      }
      if (file.size === 0) {
        setUploadError('The selected file is empty (0 bytes).');
        return;
      }
      if (file.size > MAX_CLIENT_BYTES) {
        setUploadError('File exceeds the 50 MB upload limit.');
        return;
      }

      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append('modFile', file);
        const res = await fetch('/api/mods/upload', {
          method: 'POST',
          body: formData
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to upload and inspect mod.');
        }
        applyInspectionResult(data.inspection);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Upload failed.');
      } finally {
        setIsUploading(false);
      }
    },
    [applyInspectionResult]
  );

  const loadSampleMod = async (sampleId: SampleInfo['id']) => {
    setUploadError(null);
    setIsUploading(true);
    try {
      const res = await fetch('/api/mods/load-sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sampleId })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load sample mod.');
      }
      applyInspectionResult(data.inspection);
      if (sampleId === 'sample-fabric-datapack') {
        setTargetVersion('1.21.4');
        setTargetLoader('fabric');
      } else {
        setTargetVersion('1.21.4');
        setTargetLoader('forge');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Sample load failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const resetAll = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setInspection(null);
    setPreflight(null);
    setActiveJob(null);
    setModrinthLookup(null);
    setIsSearchingModrinth(false);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Run live pre-flight compatibility analysis whenever inspection or source/target settings change
  useEffect(() => {
    if (!inspection) {
      setPreflight(null);
      return;
    }

    let cancelled = false;
    setIsAnalyzingPreflight(true);

    fetch('/api/mods/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uploadId: inspection.uploadId,
        sourceVersion,
        sourceLoader,
        targetVersion,
        targetLoader
      })
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Analysis failed');
        if (!cancelled) {
          setPreflight(data.analysis);
        }
      })
      .catch(() => {
        if (!cancelled) setPreflight(null);
      })
      .finally(() => {
        if (!cancelled) setIsAnalyzingPreflight(false);
      });

    return () => {
      cancelled = true;
    };
  }, [inspection, sourceVersion, sourceLoader, targetVersion, targetLoader]);

  const startConversionJob = async () => {
    if (!inspection) return;
    setUploadError(null);
    setIsSubmittingJob(true);
    setModrinthLookup(null);
    setIsSearchingModrinth(false);

    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId: inspection.uploadId,
          sourceVersion,
          sourceLoader,
          targetVersion,
          targetLoader
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to start conversion job.');
      }

      const initialJob = data.job as ConversionJob;
      setActiveJob(initialJob);

      const poll = async () => {
        try {
          const pollRes = await fetch(`/api/jobs/${initialJob.jobId}`);
          const pollData = await pollRes.json();
          if (!pollRes.ok) return;
          const updated = pollData.job as ConversionJob;
          setActiveJob(updated);
          if (
            updated.status === 'succeeded' ||
            updated.status === 'incompatible' ||
            updated.status === 'failed'
          ) {
            if (pollTimerRef.current !== null) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            saveJobToLocalHistory(updated);
            onHistoryUpdated?.();

            if (updated.status === 'incompatible') {
              setIsSearchingModrinth(true);
              fetch(`/api/jobs/${updated.jobId}/modrinth`)
                .then((r) => (r.ok ? r.json() : null))
                .then((mData) => {
                  if (mData?.modrinth) {
                    setModrinthLookup(mData.modrinth as ModrinthLookupResult);
                  }
                })
                .catch(() => {})
                .finally(() => setIsSearchingModrinth(false));
            }
          }
        } catch {
          // Transient polling error ignored; next tick retries
        }
      };

      pollTimerRef.current = window.setInterval(poll, 350);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to submit conversion job.');
    } finally {
      setIsSubmittingJob(false);
    }
  };

  const isJobRunning = activeJob?.status === 'queued' || activeJob?.status === 'running';

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Page Title */}
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
            Mod Compatibility &amp; Conversion Workbench
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
            Upload a Minecraft <span className="font-mono text-cyan-200">.jar</span> mod archive,
            verify detected source metadata, choose your target setup, and run real server-side
            compatibility checks and transformations.
          </p>
        </div>

        {inspection && (
          <button
            type="button"
            onClick={resetAll}
            disabled={isJobRunning}
            className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-rose-400/50 hover:text-rose-200 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Start Over</span>
          </button>
        )}
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-cyan-400/40 bg-cyan-950/50 px-4 py-3 text-sm text-cyan-100"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-xs font-semibold text-cyan-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload / Job Error Alert */}
      {uploadError && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3.5 text-sm text-rose-200"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <div className="font-semibold text-rose-100">Validation Error</div>
            <p className="mt-0.5 text-rose-200/90">{uploadError}</p>
          </div>
        </div>
      )}

      <div className="space-y-6">
        {/* STEP 1 — UPLOAD MOD */}
        <section className="onick-panel-accent rounded-2xl p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Step 1. Upload Mod Archive (.jar)
              </h2>
              <p className="text-xs text-slate-400">
                Files are inspected statically without execution and deleted automatically after 30 minutes.
              </p>
            </div>
            {inspection && (
              <span className="font-mono text-xs text-emerald-300">
                Uploaded · {formatBytes(inspection.fileSizeBytes)}
              </span>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".jar"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadFile(f);
            }}
          />

          {!inspection ? (
            <>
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
                  if (f) void uploadFile(f);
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
                      Inspecting JAR archive safely...
                    </p>
                    <p className="text-xs text-slate-400">
                      Checking ZIP headers, loader descriptors, Mixins, and bytecode metadata
                    </p>
                  </div>
                ) : (
                  <>
                    <UploadCloud className="h-11 w-11 text-cyan-300" aria-hidden="true" />
                    <p className="mt-3 font-display text-base font-bold text-white">
                      Drag and drop your Minecraft mod .jar file here
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Accepts .jar archives only · Maximum size 50 MB
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="onick-cta-button mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white"
                    >
                      <UploadCloud className="h-4 w-4" aria-hidden="true" />
                      <span>UPLOAD MOD</span>
                    </button>
                  </>
                )}
              </div>

              {/* Optional real sample JAR test buttons */}
              {samples.length > 0 && (
                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                    <FlaskConical className="h-4 w-4 text-purple-400" />
                    <span>No .jar handy? Test the real backend pipeline with a generated sample JAR:</span>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {samples.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        disabled={isUploading}
                        onClick={() => void loadSampleMod(s.id)}
                        className="flex flex-col items-start rounded-xl border border-white/10 bg-[#070B1E] p-3.5 text-left transition-colors hover:border-cyan-400/45 hover:bg-cyan-500/5 disabled:opacity-50"
                      >
                        <div className="text-xs font-bold text-cyan-200">{s.title}</div>
                        <div className="mt-1 text-[11px] text-slate-400">{s.subtitle}</div>
                        <div className="mt-1.5 text-[11px] font-medium text-purple-300">
                          {s.expectedOutcome}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-400/30 bg-emerald-950/15 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3.5 min-w-0">
                <FileArchive className="mt-0.5 h-8 w-8 shrink-0 text-cyan-300" />
                <div className="min-w-0">
                  <div className="truncate font-mono text-sm font-semibold text-white">
                    {inspection.originalFileName}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                    <span className="font-mono">{formatBytes(inspection.fileSizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">SHA-256: {inspection.sha256Prefix}</span>
                    <span aria-hidden="true">·</span>
                    <span>{inspection.entryCount} archive entries</span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <button
                  type="button"
                  disabled={isJobRunning}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-cyan-400/30 bg-[#080D24] px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:border-cyan-300/60 disabled:opacity-50"
                >
                  Replace JAR
                </button>
                <button
                  type="button"
                  disabled={isJobRunning}
                  onClick={resetAll}
                  aria-label="Remove selected mod"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-950/30 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:border-rose-400/60 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* STEP 2 & STEP 3 — SOURCE & TARGET DETAILS */}
        {inspection && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* STEP 2 — SOURCE MOD DETAILS */}
            <section className="onick-panel rounded-2xl p-6">
              <h2 className="font-display text-lg font-bold text-white">
                Step 2. Source Mod Details
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Suggested from static JAR inspection—always review and adjust if metadata is missing or ambiguous.
              </p>

              {/* Inspected Summary Readout */}
              <div className="mt-4 rounded-xl border border-white/10 bg-[#060919] p-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-slate-400">Mod Name / ID</div>
                    <div className="mt-0.5 truncate font-semibold text-white">
                      {inspection.modName || 'Unknown'}{' '}
                      {inspection.modId ? (
                        <span className="font-mono text-cyan-300">({inspection.modId})</span>
                      ) : null}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Detected Setup</div>
                    <div className="mt-0.5 font-mono font-semibold text-cyan-200">
                      {inspection.detectedMinecraftVersion || 'Unspecified'} ·{' '}
                      {inspection.detectedLoader.toUpperCase()}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Compiled Bytecode</div>
                    <div className="mt-0.5 font-mono text-slate-200">
                      {inspection.classFileCount} .class file(s)
                      {inspection.requiredJavaVersion
                        ? ` · Java ${inspection.requiredJavaVersion}`
                        : ' · Pure Data/Assets'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Mixins &amp; Pack Format</div>
                    <div className="mt-0.5 font-mono text-slate-200">
                      {inspection.mixinConfigs.length} Mixin(s) ·{' '}
                      {inspection.packFormat !== null ? `pack_format ${inspection.packFormat}` : 'No pack.mcmeta'}
                    </div>
                  </div>
                </div>
                {inspection.inspectionWarnings.length > 0 && (
                  <div className="mt-3 border-t border-white/10 pt-2.5 text-[11px] text-amber-300">
                    {inspection.inspectionWarnings[0]}
                  </div>
                )}
              </div>

              <div className="mt-5 space-y-4">
                <VersionSelector
                  id="source-version"
                  label="Current Minecraft Version"
                  versions={versions}
                  value={sourceVersion}
                  onChange={setSourceVersion}
                  disabled={isJobRunning}
                  showSupportHint={false}
                />

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Current Mod Loader
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {LOADERS.map((loader) => {
                      const active = sourceLoader === loader.id;
                      return (
                        <button
                          key={loader.id}
                          type="button"
                          disabled={isJobRunning}
                          onClick={() => setSourceLoader(loader.id)}
                          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                              : 'border-white/10 bg-[#070A1B] text-slate-300 hover:border-white/25 hover:text-white'
                          } disabled:opacity-50`}
                        >
                          <LoaderIcon loader={loader.id} className="h-4 w-4" />
                          <span>{loader.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* STEP 3 — TARGET DETAILS */}
            <section className="onick-panel rounded-2xl p-6">
              <h2 className="font-display text-lg font-bold text-white">
                Step 3. Target Version &amp; Loader
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Available Minecraft versions are shown alongside whether the conversion engine supports your mod type.
              </p>

              <div className="mt-4 space-y-4">
                <VersionSelector
                  id="target-version"
                  label="Target Minecraft Version"
                  versions={versions}
                  value={targetVersion}
                  onChange={setTargetVersion}
                  disabled={isJobRunning}
                  showSupportHint={true}
                />

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Target Mod Loader
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {LOADERS.map((loader) => {
                      const available = targetVersionInfo
                        ? targetVersionInfo.availableLoaders.includes(loader.id)
                        : true;
                      const active = targetLoader === loader.id;
                      return (
                        <button
                          key={loader.id}
                          type="button"
                          disabled={isJobRunning || !available}
                          onClick={() => setTargetLoader(loader.id)}
                          title={
                            available
                              ? `Select ${loader.label}`
                              : `${loader.label} does not target Minecraft ${targetVersion}`
                          }
                          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            !available
                              ? 'cursor-not-allowed border-white/5 bg-white/[0.02] text-slate-600'
                              : active
                                ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-100'
                                : 'border-white/10 bg-[#070A1B] text-slate-300 hover:border-white/25 hover:text-white'
                          } disabled:opacity-60`}
                        >
                          <LoaderIcon loader={loader.id} className="h-4 w-4" />
                          <span>{loader.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Pre-Flight Compatibility Preview */}
                <div className="rounded-xl border border-white/10 bg-[#060919] p-4">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="text-slate-300">Pre-Flight Compatibility Check</span>
                    {isAnalyzingPreflight ? (
                      <span className="text-cyan-300">Evaluating...</span>
                    ) : preflight ? (
                      <span
                        className={
                          preflight.supported ? 'text-emerald-300' : 'text-amber-300'
                        }
                      >
                        {preflight.supported ? 'Conversion Supported' : 'Not Auto-Convertible'}
                      </span>
                    ) : null}
                  </div>
                  {preflight && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {preflight.supported ? preflight.summary : preflight.blockerReason || preflight.summary}
                    </p>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* STEP 4 — ANALYZE AND CONVERT */}
        {inspection && (
          <section className="onick-panel rounded-2xl p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Step 4. Analyze &amp; Convert
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Target path:{' '}
                  <span className="font-mono text-cyan-200">
                    {sourceVersion} ({sourceLoader})
                  </span>{' '}
                  <ArrowRight className="inline h-3.5 w-3.5 text-slate-400" />{' '}
                  <span className="font-mono text-fuchsia-200">
                    {targetVersion} ({targetLoader})
                  </span>
                </p>
              </div>

              <button
                type="button"
                disabled={isJobRunning || isSubmittingJob}
                onClick={() => void startConversionJob()}
                className="onick-cta-button inline-flex min-h-[48px] items-center justify-center gap-2.5 whitespace-nowrap shrink-0 rounded-xl px-7 py-3 font-display text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isJobRunning || isSubmittingJob ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>PROCESSING JOB...</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4" aria-hidden="true" />
                    <span>CONVERT</span>
                  </>
                )}
              </button>
            </div>

            {/* Real Backend Worker Stage Progress */}
            {activeJob && (
              <div className="mt-6 space-y-5 border-t border-white/10 pt-5">
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      Job Progress ({activeJob.status.toUpperCase()})
                    </span>
                    <span className="font-mono font-semibold text-cyan-300">
                      {activeJob.progressPercent}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
                    <div
                      className={`h-full transition-all duration-300 ${
                        activeJob.status === 'succeeded'
                          ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                          : activeJob.status === 'incompatible' || activeJob.status === 'failed'
                            ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                            : 'bg-gradient-to-r from-cyan-400 via-indigo-400 to-fuchsia-500'
                      }`}
                      style={{ width: `${activeJob.progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {activeJob.stages.map((stage, idx) => (
                    <div
                      key={stage.id}
                      className={`rounded-xl border p-3.5 text-xs ${
                        stage.status === 'completed'
                          ? 'border-emerald-400/30 bg-emerald-950/15'
                          : stage.status === 'running'
                            ? 'border-cyan-400/45 bg-cyan-950/20'
                            : stage.status === 'failed'
                              ? 'border-rose-400/40 bg-rose-950/20'
                              : 'border-white/10 bg-[#060919]/80 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          0{idx + 1}. {stage.label}
                        </span>
                        {stage.status === 'completed' && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        )}
                        {stage.status === 'running' && (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-300" />
                        )}
                        {stage.status === 'failed' && (
                          <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                        )}
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                        {stage.message}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Concise Diagnostic Worker Log */}
                <div className="rounded-xl border border-white/10 bg-[#050714] p-3.5">
                  <div className="mb-2 text-[11px] font-semibold text-slate-400">
                    Worker Diagnostics
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto font-mono text-[11px]">
                    {activeJob.logs.map((log, index) => (
                      <div
                        key={index}
                        className={
                          log.level === 'error'
                            ? 'text-rose-300'
                            : log.level === 'warn'
                              ? 'text-amber-300'
                              : 'text-slate-300'
                        }
                      >
                        <span className="text-slate-500">
                          [{new Date(log.timestamp).toLocaleTimeString()}]
                        </span>{' '}
                        {log.message}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* STEP 5 — RESULT */}
        {activeJob &&
          (activeJob.status === 'succeeded' ||
            activeJob.status === 'incompatible' ||
            activeJob.status === 'failed') && (
            <section
              className={`rounded-2xl border p-6 ${
                activeJob.status === 'succeeded'
                  ? 'border-emerald-400/40 bg-emerald-950/20'
                  : 'border-amber-400/35 bg-[#120D1F]/90'
              }`}
            >
              {activeJob.status === 'succeeded' && activeJob.result ? (
                <div>
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-400" />
                      <div>
                        <h2 className="font-display text-xl font-bold text-white">
                          Conversion Succeeded &amp; Validated
                        </h2>
                        <p className="mt-1 text-sm text-emerald-100/90">
                          Generated <span className="font-mono font-semibold">{activeJob.result.outputFileName}</span> for Minecraft{' '}
                          <span className="font-mono">{activeJob.result.targetVersion}</span> ({activeJob.result.targetLoader}).
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 shrink-0">
                      <a
                        href={`/api/jobs/${activeJob.jobId}/download`}
                        className="onick-cta-button inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-bold text-white"
                      >
                        <Download className="h-4 w-4" />
                        <span>DOWNLOAD CONVERTED MOD</span>
                      </a>
                      <a
                        href={`/api/jobs/${activeJob.jobId}/report`}
                        className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                      >
                        <FileText className="h-4 w-4" />
                        <span>Download Report</span>
                      </a>
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-white/10 bg-[#060919]/80 p-4">
                      <h3 className="text-xs font-semibold text-cyan-300">
                        Transformations Applied
                      </h3>
                      <ul className="mt-2.5 space-y-1.5 text-xs text-slate-200">
                        {activeJob.result.transformationsApplied.map((t, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-emerald-400" aria-hidden="true">
                              •
                            </span>
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#060919]/80 p-4">
                      <h3 className="text-xs font-semibold text-cyan-300">
                        Post-Build Validation Checks
                      </h3>
                      <ul className="mt-2.5 space-y-2 text-xs">
                        {activeJob.result.validationChecks.map((check, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <div>
                              <span className="font-semibold text-white">{check.label}:</span>{' '}
                              <span className="text-slate-300">{check.detail}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-5 flex justify-end">
                    <button
                      type="button"
                      onClick={resetAll}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Start Another Conversion</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="flex items-start gap-3">
                      <ShieldAlert className="mt-0.5 h-7 w-7 shrink-0 text-amber-400" />
                      <div>
                        <h2 className="font-display text-xl font-bold text-white">
                          Conversion Stopped Safely — Compatibility Report Ready
                        </h2>
                        <p className="mt-1 text-sm text-amber-100/90">
                          Halted at stage <span className="font-mono font-semibold">{activeJob.currentStage}</span>. No output JAR was generated so you will not receive a broken mod file.
                        </p>
                      </div>
                    </div>

                    <a
                      href={`/api/jobs/${activeJob.jobId}/report`}
                      className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/25"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Download Compatibility Report</span>
                    </a>
                  </div>

                  <div className="mt-5 rounded-xl border border-amber-400/25 bg-[#08091A] p-4 text-sm text-slate-200">
                    <div className="font-semibold text-amber-200">Reason</div>
                    <p className="mt-1 leading-relaxed text-slate-300">
                      {activeJob.compatibility?.blockerReason ||
                        activeJob.errorMessage ||
                        'Compatibility requirements were not satisfied.'}
                    </p>
                  </div>

                  {activeJob.compatibility && (
                    <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-[#060919]/85 p-4">
                        <h3 className="text-xs font-semibold text-cyan-300">
                          Inspection &amp; Analysis Findings
                        </h3>
                        <ul className="mt-2.5 space-y-2.5 text-xs">
                          {activeJob.compatibility.findings.map((f, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              {f.severity === 'blocker' ? (
                                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                              ) : f.severity === 'warning' ? (
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                              ) : (
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
                              )}
                              <div>
                                <div className="font-semibold text-white">{f.title}</div>
                                <div className="mt-0.5 text-slate-400">{f.detail}</div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#060919]/85 p-4">
                        <h3 className="text-xs font-semibold text-cyan-300">
                          Recommended Next Steps
                        </h3>
                        <ul className="mt-2.5 space-y-2 text-xs text-slate-300">
                          {activeJob.compatibility.recommendedActions.map((act, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="text-purple-400" aria-hidden="true">
                                &rarr;
                              </span>
                              <span>{act}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  {/* Live Official Build Finder (Modrinth) & Portable Assets/Data Extractor */}
                  <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {/* Modrinth Official Build Lookup */}
                    <div className="rounded-xl border border-cyan-400/25 bg-[#060919]/90 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-cyan-300">
                          Official Build Finder (Modrinth Live Check)
                        </h3>
                        {isSearchingModrinth && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                        )}
                      </div>

                      {isSearchingModrinth ? (
                        <p className="mt-2 text-xs text-slate-400">
                          Checking Modrinth by SHA-512 hash and mod ID for an official{' '}
                          {activeJob.targetVersion} ({activeJob.targetLoader}) release...
                        </p>
                      ) : modrinthLookup ? (
                        <div className="mt-2 space-y-2.5 text-xs">
                          <p className="leading-relaxed text-slate-300">{modrinthLookup.note}</p>

                          {modrinthLookup.targetMatches.length > 0 && (
                            <div className="space-y-2">
                              {modrinthLookup.targetMatches.map((ver) => (
                                <div
                                  key={ver.versionId}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400/30 bg-emerald-950/20 px-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-mono font-semibold text-white">
                                      {ver.fileName}
                                    </div>
                                    <div className="text-[11px] text-emerald-200/80">
                                      v{ver.versionNumber} · {formatBytes(ver.fileSize)}
                                    </div>
                                  </div>
                                  <a
                                    href={ver.downloadUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                    <span>Official JAR</span>
                                  </a>
                                </div>
                              ))}
                            </div>
                          )}

                          {modrinthLookup.found && modrinthLookup.availableGameVersions.length > 0 && (
                            <div className="text-[11px] text-slate-400">
                              Published MC versions:{' '}
                              <span className="font-mono text-slate-200">
                                {modrinthLookup.availableGameVersions.join(', ')}
                              </span>
                            </div>
                          )}

                          {modrinthLookup.projectUrl && (
                            <a
                              href={modrinthLookup.projectUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 font-semibold text-cyan-300 hover:text-cyan-200"
                            >
                              <span>View {modrinthLookup.title} on Modrinth</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-slate-400">
                          Check Modrinth or CurseForge for an official release matching{' '}
                          {activeJob.targetVersion} ({activeJob.targetLoader}).
                        </p>
                      )}
                    </div>

                    {/* Portable Assets & Data Pack Extractor */}
                    <div className="rounded-xl border border-purple-400/25 bg-[#060919]/90 p-4">
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-purple-300" />
                        <h3 className="text-xs font-semibold text-purple-200">
                          Portable Assets &amp; Data Pack Export
                        </h3>
                      </div>
                      {activeJob.inspection &&
                      (activeJob.inspection.hasResourcePackFiles ||
                        activeJob.inspection.hasDataPackFiles) ? (
                        <div className="mt-2 space-y-3 text-xs">
                          <p className="leading-relaxed text-slate-300">
                            Extract and convert this mod&apos;s portable{' '}
                            <span className="font-mono text-cyan-200">assets/</span> and{' '}
                            <span className="font-mono text-cyan-200">data/</span> folders for
                            Minecraft <span className="font-mono">{activeJob.targetVersion}</span>{' '}
                            (updates <span className="font-mono">pack.mcmeta</span> and 1.20/1.21
                            datapack folder names; excludes compiled Java classes &amp; Mixins).
                          </p>
                          <a
                            href={`/api/jobs/${activeJob.jobId}/extract-pack`}
                            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-purple-400/40 bg-purple-500/15 px-4 py-2 text-xs font-semibold text-purple-100 hover:bg-purple-500/25"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Download Portable Assets &amp; Data Pack (.zip)</span>
                          </a>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs leading-relaxed text-slate-400">
                          No portable <span className="font-mono">assets/</span> or{' '}
                          <span className="font-mono">data/</span> files were detected in this JAR.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 flex justify-end">
                    <button
                      type="button"
                      onClick={resetAll}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Upload Another Mod</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
      </div>
    </main>
  );
};
