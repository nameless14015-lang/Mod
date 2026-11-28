export type ModLoader = 'forge' | 'fabric' | 'neoforge';

export type VersionEra = 'Modern (1.21+)' | '1.20 Era' | '1.16–1.19 Era' | 'Legacy (≤1.12.2)';

export type EngineSupportTier = 'metadata_and_pack' | 'inspection_only';

export interface MinecraftVersionInfo {
  id: string;
  label: string;
  era: VersionEra;
  releaseDate: string;
  javaVersion: number;
  dataPackFormat: number;
  resourcePackFormat: number;
  availableLoaders: ModLoader[];
  engineSupport: EngineSupportTier;
  breakingNotes: string;
}

export interface ModDependencyInfo {
  modId: string;
  versionRange: string;
  mandatory?: boolean;
}

export interface ModInspectionResult {
  uploadId: string;
  originalFileName: string;
  fileSizeBytes: number;
  sha256Prefix: string;
  sha512: string;
  detectedLoader: ModLoader | 'quilt' | 'unknown';
  detectedMinecraftVersion: string | null;
  detectedVersionConstraint: string | null;
  modId: string | null;
  modName: string | null;
  modVersion: string | null;
  authors: string[];
  description: string | null;
  metadataFiles: string[];
  mixinConfigs: string[];
  classFileCount: number;
  javaMajorVersions: number[];
  requiredJavaVersion: number | null;
  detectedPackages: string[];
  mappingHint: 'intermediary' | 'srg_or_mojang' | 'mixed_or_unknown' | 'none';
  hasEmbeddedJars: boolean;
  embeddedJarCount: number;
  hasDataPackFiles: boolean;
  hasLegacyDataFolders: boolean;
  hasResourcePackFiles: boolean;
  packFormat: number | null;
  dependencies: ModDependencyInfo[];
  isSignedJar: boolean;
  entryCount: number;
  inspectionWarnings: string[];
}

export interface ModrinthOfficialVersion {
  versionId: string;
  versionNumber: string;
  name: string;
  gameVersions: string[];
  loaders: string[];
  downloadUrl: string;
  fileName: string;
  fileSize: number;
  datePublished: string;
}

export interface ModrinthLookupResult {
  found: boolean;
  matchType: 'exact_hash' | 'search_match' | 'none';
  projectId?: string;
  slug?: string;
  title?: string;
  projectUrl?: string;
  targetMatches: ModrinthOfficialVersion[];
  availableGameVersions: string[];
  availableLoaders: string[];
  note: string;
}

export interface CompatibilityFinding {
  code: string;
  severity: 'pass' | 'info' | 'warning' | 'blocker';
  title: string;
  detail: string;
}

export interface CompatibilityAnalysis {
  supported: boolean;
  supportLevel: 'full_supported' | 'not_supported';
  ruleId: string;
  summary: string;
  blockerReason: string | null;
  plannedTransformations: string[];
  findings: CompatibilityFinding[];
  recommendedActions: string[];
}

export type JobStageId =
  | 'upload_validation'
  | 'metadata_inspection'
  | 'dependency_analysis'
  | 'compatibility_checks'
  | 'transformations'
  | 'build_validation';

export type JobStageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export interface JobStageState {
  id: JobStageId;
  label: string;
  status: JobStageStatus;
  message: string;
  startedAt?: string;
  completedAt?: string;
}

export type ConversionJobStatus = 'queued' | 'running' | 'succeeded' | 'incompatible' | 'failed';

export interface ConversionJobResult {
  outputFileName?: string;
  outputSizeBytes?: number;
  targetVersion: string;
  targetLoader: ModLoader;
  transformationsApplied: string[];
  validationChecks: { label: string; passed: boolean; detail: string }[];
  downloadAvailable: boolean;
  expiresAt?: string;
}

export interface ConversionJob {
  jobId: string;
  uploadId: string;
  originalFileName: string;
  sourceVersion: string;
  sourceLoader: ModLoader;
  targetVersion: string;
  targetLoader: ModLoader;
  status: ConversionJobStatus;
  currentStage: JobStageId;
  progressPercent: number;
  stages: JobStageState[];
  logs: { timestamp: string; level: 'info' | 'warn' | 'error'; message: string }[];
  inspection?: ModInspectionResult;
  compatibility?: CompatibilityAnalysis;
  result?: ConversionJobResult;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalHistoryItem {
  jobId: string;
  originalFileName: string;
  modName: string | null;
  sourceVersion: string;
  sourceLoader: ModLoader;
  targetVersion: string;
  targetLoader: ModLoader;
  status: ConversionJobStatus;
  outputFileName?: string;
  summary: string;
  createdAt: string;
}
