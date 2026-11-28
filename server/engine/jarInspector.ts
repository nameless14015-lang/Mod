import crypto from 'node:crypto';
import JSZip from 'jszip';
import { parse as parseToml } from 'smol-toml';
import type { ModDependencyInfo, ModInspectionResult, ModLoader } from '../../src/types/mod.ts';

const MAX_ZIP_ENTRIES = 15000;
const MAX_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB zip-bomb guard

const LEGACY_PLURAL_DATA_PREFIXES = [
  '/recipes/',
  '/loot_tables/',
  '/advancements/',
  '/structures/',
  '/tags/items/',
  '/tags/blocks/',
  '/tags/entity_types/',
  '/tags/fluids/',
  '/tags/game_events/'
];

function javaMajorToVersion(major: number): number {
  // Java class major versions: 52 = Java 8, 61 = Java 17, 65 = Java 21
  if (major <= 44) return 1;
  return major - 44;
}

function normalizeMinecraftVersionHint(raw: unknown): {
  exact: string | null;
  constraint: string | null;
} {
  if (typeof raw !== 'string') {
    if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'string') {
      return normalizeMinecraftVersionHint(raw[0]);
    }
    return { exact: null, constraint: null };
  }

  const trimmed = raw.trim();
  const match = trimmed.match(/1\.\d+(?:\.\d+)?/);
  return {
    exact: match ? match[0] : null,
    constraint: trimmed || null
  };
}

function parseManifest(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let currentKey: string | null = null;
  for (const line of lines) {
    if (line.startsWith(' ') && currentKey) {
      result[currentKey] += line.slice(1);
    } else {
      const idx = line.indexOf(':');
      if (idx > 0) {
        currentKey = line.slice(0, idx).trim();
        result[currentKey] = line.slice(idx + 1).trim();
      }
    }
  }
  return result;
}

function isUnsafeZipEntryPath(entryName: string): boolean {
  if (entryName.includes('\0')) return true;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return true;
  const normalized = entryName.replace(/\\/g, '/');
  const segments = normalized.split('/');
  return segments.some((seg) => seg === '..');
}

export async function inspectModJarBuffer(
  buffer: Buffer,
  uploadId: string,
  originalFileName: string
): Promise<ModInspectionResult> {
  if (buffer.length < 4) {
    throw new Error('The uploaded file is too small to be a valid JAR archive.');
  }

  // Verify ZIP magic header (PK\x03\x04 or PK\x05\x06)
  const sig = buffer.subarray(0, 4);
  const isPkZip =
    sig[0] === 0x50 &&
    sig[1] === 0x4b &&
    ((sig[2] === 0x03 && sig[3] === 0x04) || (sig[2] === 0x05 && sig[3] === 0x06));
  if (!isPkZip) {
    throw new Error('Invalid archive header. Minecraft mods must be valid .jar (ZIP) archives.');
  }

  const sha256Prefix = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12);
  const sha512 = crypto.createHash('sha512').update(buffer).digest('hex');

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  } catch {
    throw new Error('Unable to parse JAR archive. The file appears corrupted or truncated.');
  }

  const entryNames = Object.keys(zip.files);
  if (entryNames.length === 0) {
    throw new Error('The uploaded JAR archive is empty.');
  }
  if (entryNames.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Archive contains too many entries (${entryNames.length} > ${MAX_ZIP_ENTRIES}).`);
  }

  for (const name of entryNames) {
    if (isUnsafeZipEntryPath(name)) {
      throw new Error('Security check failed: archive contains an unsafe or path-traversal entry name.');
    }
  }

  const warnings: string[] = [];
  const metadataFiles: string[] = [];
  const mixinConfigs = new Set<string>();
  const javaMajorSet = new Set<number>();
  const detectedPackageSet = new Set<string>();
  const dependencies: ModDependencyInfo[] = [];

  let totalEstimatedBytes = 0;
  let classFileCount = 0;
  let embeddedJarCount = 0;
  let hasDataPackFiles = false;
  let hasLegacyDataFolders = false;
  let hasResourcePackFiles = false;
  let isSignedJar = false;
  let hasIntermediaryHints = false;
  let hasSrgOrMojangHints = false;

  for (const name of entryNames) {
    const fileObj = zip.files[name];
    if (fileObj.dir) continue;

    // Track uncompressed size safely where metadata exists
    const internalData = (fileObj as unknown as { _data?: { uncompressedSize?: number } })._data;
    if (internalData && typeof internalData.uncompressedSize === 'number') {
      totalEstimatedBytes += internalData.uncompressedSize;
      if (totalEstimatedBytes > MAX_UNCOMPRESSED_BYTES) {
        throw new Error('Archive exceeds maximum safe uncompressed size limit (250 MB).');
      }
    }

    const lower = name.toLowerCase();

    if (
      lower === 'fabric.mod.json' ||
      lower === 'META-INF/mods.toml'.toLowerCase() ||
      lower === 'META-INF/neoforge.mods.toml'.toLowerCase() ||
      lower === 'mcmod.info' ||
      lower === 'quilt.mod.json' ||
      lower === 'pack.mcmeta'
    ) {
      metadataFiles.push(name);
    }

    if (lower.endsWith('.mixins.json') || lower.startsWith('mixins.') && lower.endsWith('.json')) {
      mixinConfigs.add(name);
    }

    if (lower.startsWith('meta-inf/jars/') && lower.endsWith('.jar')) {
      embeddedJarCount += 1;
    }

    if (lower.startsWith('meta-inf/') && (lower.endsWith('.sf') || lower.endsWith('.rsa') || lower.endsWith('.dsa'))) {
      isSignedJar = true;
    }

    if (lower.startsWith('data/')) {
      hasDataPackFiles = true;
      for (const legacySeg of LEGACY_PLURAL_DATA_PREFIXES) {
        if (lower.includes(legacySeg)) {
          hasLegacyDataFolders = true;
        }
      }
    }

    if (lower.startsWith('assets/')) {
      hasResourcePackFiles = true;
    }

    if (lower.endsWith('.class')) {
      classFileCount += 1;
      const parts = name.split('/');
      if (parts.length >= 3) {
        detectedPackageSet.add(parts.slice(0, Math.min(3, parts.length - 1)).join('.'));
      }
      if (lower.includes('net/minecraft/class_')) {
        hasIntermediaryHints = true;
      }
      if (lower.includes('net/minecraft/src/c_') || lower.includes('net/minecraftforge/')) {
        hasSrgOrMojangHints = true;
      }

      // Inspect first few class files for Java major bytecode version without executing
      if (classFileCount <= 25) {
        try {
          const bytes = await fileObj.async('uint8array');
          if (
            bytes.length >= 8 &&
            bytes[0] === 0xca &&
            bytes[1] === 0xfe &&
            bytes[2] === 0xba &&
            bytes[3] === 0xbe
          ) {
            const major = (bytes[6] << 8) | bytes[7];
            if (major >= 45 && major <= 80) {
              javaMajorSet.add(major);
            }
          }
        } catch {
          // Non-fatal class header inspection failure
        }
      }
    }
  }

  let detectedLoader: ModLoader | 'quilt' | 'unknown' = 'unknown';
  let detectedMinecraftVersion: string | null = null;
  let detectedVersionConstraint: string | null = null;
  let modId: string | null = null;
  let modName: string | null = null;
  let modVersion: string | null = null;
  let authors: string[] = [];
  let description: string | null = null;
  let packFormat: number | null = null;

  // 1. Inspect fabric.mod.json
  const fabricEntry = zip.file('fabric.mod.json');
  if (fabricEntry) {
    try {
      const raw = await fabricEntry.async('string');
      const json = JSON.parse(raw) as Record<string, unknown>;
      detectedLoader = 'fabric';
      modId = typeof json.id === 'string' ? json.id : null;
      modName = typeof json.name === 'string' ? json.name : modId;
      modVersion = typeof json.version === 'string' ? json.version : null;
      description = typeof json.description === 'string' ? json.description : null;
      if (Array.isArray(json.authors)) {
        authors = json.authors
          .map((a) => (typeof a === 'string' ? a : (a as { name?: string })?.name))
          .filter((a): a is string => Boolean(a));
      }
      if (Array.isArray(json.mixins)) {
        for (const m of json.mixins) {
          if (typeof m === 'string') mixinConfigs.add(m);
          else if (m && typeof (m as { config?: string }).config === 'string') {
            mixinConfigs.add((m as { config: string }).config);
          }
        }
      }
      if (json.depends && typeof json.depends === 'object') {
        const deps = json.depends as Record<string, unknown>;
        for (const [depId, depVer] of Object.entries(deps)) {
          const rangeStr = Array.isArray(depVer) ? depVer.join(' || ') : String(depVer);
          dependencies.push({ modId: depId, versionRange: rangeStr, mandatory: true });
          if (depId === 'minecraft') {
            const hint = normalizeMinecraftVersionHint(depVer);
            detectedMinecraftVersion = hint.exact;
            detectedVersionConstraint = hint.constraint;
          }
        }
      }
    } catch {
      warnings.push('Found fabric.mod.json but failed to parse valid JSON metadata.');
    }
  }

  // 2. Inspect NeoForge or Forge TOML metadata
  const neoTomlEntry = zip.file('META-INF/neoforge.mods.toml');
  const forgeTomlEntry = zip.file('META-INF/mods.toml');
  const tomlEntry = neoTomlEntry || forgeTomlEntry;
  if (tomlEntry) {
    try {
      const raw = await tomlEntry.async('string');
      const parsed = parseToml(raw) as Record<string, unknown>;
      const modLoaderField = typeof parsed.modLoader === 'string' ? parsed.modLoader : '';
      if (neoTomlEntry || modLoaderField.toLowerCase().includes('neoforge')) {
        detectedLoader = 'neoforge';
      } else if (detectedLoader === 'unknown') {
        detectedLoader = 'forge';
      }

      if (Array.isArray(parsed.mods) && parsed.mods.length > 0) {
        const primary = parsed.mods[0] as Record<string, unknown>;
        modId = modId || (typeof primary.modId === 'string' ? primary.modId : null);
        modName = modName || (typeof primary.displayName === 'string' ? primary.displayName : modId);
        modVersion = modVersion || (typeof primary.version === 'string' ? primary.version : null);
        description = description || (typeof primary.description === 'string' ? primary.description : null);
        if (typeof primary.authors === 'string' && authors.length === 0) {
          authors = primary.authors.split(',').map((s) => s.trim()).filter(Boolean);
        }
      }

      if (Array.isArray(parsed.mixins)) {
        for (const m of parsed.mixins) {
          if (m && typeof (m as { config?: string }).config === 'string') {
            mixinConfigs.add((m as { config: string }).config);
          }
        }
      }

      const depsMap = parsed.dependencies as Record<string, unknown> | undefined;
      if (depsMap && typeof depsMap === 'object') {
        for (const depList of Object.values(depsMap)) {
          if (!Array.isArray(depList)) continue;
          for (const item of depList) {
            if (!item || typeof item !== 'object') continue;
            const dep = item as Record<string, unknown>;
            const depId = typeof dep.modId === 'string' ? dep.modId : 'unknown';
            const versionRange = typeof dep.versionRange === 'string' ? dep.versionRange : '*';
            const mandatory = typeof dep.mandatory === 'boolean' ? dep.mandatory : true;
            dependencies.push({ modId: depId, versionRange, mandatory });

            if (depId === 'neoforge' && !neoTomlEntry) {
              detectedLoader = 'neoforge';
            }
            if (depId === 'minecraft' && !detectedMinecraftVersion) {
              const hint = normalizeMinecraftVersionHint(versionRange);
              detectedMinecraftVersion = hint.exact;
              detectedVersionConstraint = hint.constraint;
            }
          }
        }
      }
    } catch {
      warnings.push('Found mods.toml metadata but failed to parse TOML syntax cleanly.');
    }
  }

  // 3. Inspect legacy mcmod.info (1.12.2 and earlier)
  const mcmodEntry = zip.file('mcmod.info');
  if (mcmodEntry && detectedLoader === 'unknown') {
    try {
      const raw = await mcmodEntry.async('string');
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { modList?: unknown[] })?.modList)
          ? (parsed as { modList: unknown[] }).modList
          : [];
      detectedLoader = 'forge';
      if (list.length > 0 && typeof list[0] === 'object' && list[0] !== null) {
        const primary = list[0] as Record<string, unknown>;
        modId = typeof primary.modid === 'string' ? primary.modid : null;
        modName = typeof primary.name === 'string' ? primary.name : modId;
        modVersion = typeof primary.version === 'string' ? primary.version : null;
        description = typeof primary.description === 'string' ? primary.description : null;
        if (typeof primary.mcversion === 'string') {
          const hint = normalizeMinecraftVersionHint(primary.mcversion);
          detectedMinecraftVersion = hint.exact;
          detectedVersionConstraint = hint.constraint;
        }
      }
    } catch {
      warnings.push('Found mcmod.info but could not parse JSON.');
    }
  }

  // 4. Inspect quilt.mod.json
  const quiltEntry = zip.file('quilt.mod.json');
  if (quiltEntry && detectedLoader === 'unknown') {
    detectedLoader = 'quilt';
    warnings.push('Detected Quilt mod metadata (quilt.mod.json), which is not a supported conversion target.');
  }

  // 5. Inspect MANIFEST.MF for MixinConfigs and implementation metadata
  const manifestEntry = zip.file('META-INF/MANIFEST.MF');
  if (manifestEntry) {
    try {
      const manifestText = await manifestEntry.async('string');
      const manifest = parseManifest(manifestText);
      if (manifest['MixinConfigs']) {
        for (const cfg of manifest['MixinConfigs'].split(',')) {
          const trimmed = cfg.trim();
          if (trimmed) mixinConfigs.add(trimmed);
        }
      }
      if (!modVersion && manifest['Implementation-Version']) {
        modVersion = manifest['Implementation-Version'];
      }
    } catch {
      // Ignore manifest parse error
    }
  }

  // 6. Inspect pack.mcmeta
  const packMcmetaEntry = zip.file('pack.mcmeta');
  if (packMcmetaEntry) {
    try {
      const packJson = JSON.parse(await packMcmetaEntry.async('string')) as {
        pack?: { pack_format?: number };
      };
      if (typeof packJson?.pack?.pack_format === 'number') {
        packFormat = packJson.pack.pack_format;
      }
    } catch {
      warnings.push('Found pack.mcmeta but could not parse pack_format.');
    }
  }

  // Fallback bytecode scan in class strings for loader/mixin references if small
  if (detectedLoader === 'unknown' && classFileCount > 0) {
    warnings.push('No recognized Forge, NeoForge, or Fabric mod descriptor found in this JAR.');
  }

  if (isSignedJar) {
    warnings.push('JAR contains cryptographic signature entries (META-INF/*.SF/*.RSA). Any modification invalidates original signatures.');
  }

  const javaMajorVersions = Array.from(javaMajorSet).sort((a, b) => a - b);
  const maxJavaMajor = javaMajorVersions.length > 0 ? javaMajorVersions[javaMajorVersions.length - 1] : null;
  const requiredJavaVersion = maxJavaMajor ? javaMajorToVersion(maxJavaMajor) : null;

  let mappingHint: ModInspectionResult['mappingHint'] = 'none';
  if (classFileCount > 0) {
    if (hasIntermediaryHints && !hasSrgOrMojangHints) mappingHint = 'intermediary';
    else if (hasSrgOrMojangHints && !hasIntermediaryHints) mappingHint = 'srg_or_mojang';
    else mappingHint = 'mixed_or_unknown';
  }

  return {
    uploadId,
    originalFileName,
    fileSizeBytes: buffer.length,
    sha256Prefix,
    sha512,
    detectedLoader,
    detectedMinecraftVersion,
    detectedVersionConstraint,
    modId,
    modName,
    modVersion,
    authors,
    description,
    metadataFiles,
    mixinConfigs: Array.from(mixinConfigs),
    classFileCount,
    javaMajorVersions,
    requiredJavaVersion,
    detectedPackages: Array.from(detectedPackageSet).slice(0, 12),
    mappingHint,
    hasEmbeddedJars: embeddedJarCount > 0,
    embeddedJarCount,
    hasDataPackFiles,
    hasLegacyDataFolders,
    hasResourcePackFiles,
    packFormat,
    dependencies,
    isSignedJar,
    entryCount: entryNames.length,
    inspectionWarnings: warnings
  };
}
