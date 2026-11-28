import JSZip from 'jszip';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import type {
  CompatibilityAnalysis,
  ModInspectionResult,
  ModLoader
} from '../../src/types/mod.ts';
import { findVersionInfo } from '../data/versions.ts';

export interface ConversionOutput {
  outputBuffer: Buffer;
  outputFileName: string;
  transformationsApplied: string[];
  validationChecks: { label: string; passed: boolean; detail: string }[];
}

const PLURAL_TO_SINGULAR_MAP: Array<[string, string]> = [
  ['/recipes/', '/recipe/'],
  ['/loot_tables/', '/loot_table/'],
  ['/advancements/', '/advancement/'],
  ['/structures/', '/structure/'],
  ['/tags/items/', '/tags/item/'],
  ['/tags/blocks/', '/tags/block/'],
  ['/tags/entity_types/', '/tags/entity_type/'],
  ['/tags/fluids/', '/tags/fluid/'],
  ['/tags/game_events/', '/tags/game_event/']
];

function sanitizeModId(raw: string | null, fallbackName: string): string {
  const base = (raw || fallbackName.replace(/\.jar$/i, ''))
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!base || !/^[a-z]/.test(base)) {
    return `onick_${base || 'mod'}`;
  }
  return base.slice(0, 48);
}

function buildSafeOutputFileName(
  originalFileName: string,
  targetVersion: string,
  targetLoader: ModLoader
): string {
  const base = originalFileName
    .replace(/\.jar$/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/[-_](?:1\.\d+(?:\.\d+)?|fabric|forge|neoforge)/gi, '')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '');
  const cleanBase = base || 'converted-mod';
  return `${cleanBase}-${targetVersion}-${targetLoader}.jar`;
}

function migrateDataEntryPath(entryPath: string): { newPath: string; changed: boolean } {
  if (!entryPath.startsWith('data/')) {
    return { newPath: entryPath, changed: false };
  }
  for (const [plural, singular] of PLURAL_TO_SINGULAR_MAP) {
    if (entryPath.includes(plural)) {
      return {
        newPath: entryPath.replace(plural, singular),
        changed: true
      };
    }
  }
  return { newPath: entryPath, changed: false };
}

function getForgeMajorLoaderRange(versionId: string): string {
  if (versionId.startsWith('1.21')) return '[51,)';
  if (versionId.startsWith('1.20.6')) return '[50,)';
  if (versionId.startsWith('1.20.4')) return '[49,)';
  if (versionId.startsWith('1.20.2')) return '[48,)';
  if (versionId.startsWith('1.20')) return '[47,)';
  if (versionId.startsWith('1.19')) return '[43,)';
  return '[40,)';
}

function getNeoForgeVersionRange(versionId: string): string {
  if (versionId === '1.21.5') return '[21.5,)';
  if (versionId === '1.21.4') return '[21.4,)';
  if (versionId === '1.21.3') return '[21.3,)';
  if (versionId === '1.21.1' || versionId === '1.21') return '[21.0,)';
  if (versionId === '1.20.6') return '[20.6,)';
  if (versionId === '1.20.4') return '[20.4,)';
  return '[20.2,)';
}

export async function runConversionPipeline(
  inputBuffer: Buffer,
  inspection: ModInspectionResult,
  compatibility: CompatibilityAnalysis,
  targetVersion: string,
  targetLoader: ModLoader
): Promise<ConversionOutput> {
  if (!compatibility.supported) {
    throw new Error(compatibility.blockerReason || 'Requested conversion is not supported.');
  }

  const targetInfo = findVersionInfo(targetVersion);
  if (!targetInfo) {
    throw new Error(`Target version ${targetVersion} is not in the version catalogue.`);
  }

  const zip = await JSZip.loadAsync(inputBuffer, { checkCRC32: true });
  const transformationsApplied: string[] = [];

  const isDataOrResourceOnly =
    inspection.classFileCount === 0 && inspection.mixinConfigs.length === 0;
  const targetNumeric = Number.parseFloat(targetVersion.replace(/^1\./, ''));
  const shouldMigrate121DataFolders = isDataOrResourceOnly && targetNumeric >= 21;

  // 1. Migrate 1.21 plural datapack paths if applicable
  if (shouldMigrate121DataFolders) {
    let renamedCount = 0;
    const allPaths = Object.keys(zip.files);
    for (const oldPath of allPaths) {
      const entry = zip.files[oldPath];
      if (entry.dir) continue;
      const { newPath, changed } = migrateDataEntryPath(oldPath);
      if (changed && oldPath !== newPath) {
        const content = await entry.async('nodebuffer');
        zip.remove(oldPath);
        zip.file(newPath, content);
        renamedCount += 1;
      }
    }
    if (renamedCount > 0) {
      transformationsApplied.push(
        `Migrated ${renamedCount} datapack file path(s) to Minecraft 1.21+ singular directory schema`
      );
    }
  }

  // 2. Strip invalidated cryptographic JAR signatures
  let removedSignatures = 0;
  for (const name of Object.keys(zip.files)) {
    const lower = name.toLowerCase();
    if (lower.startsWith('meta-inf/') && (lower.endsWith('.sf') || lower.endsWith('.rsa') || lower.endsWith('.dsa'))) {
      zip.remove(name);
      removedSignatures += 1;
    }
  }
  if (removedSignatures > 0) {
    transformationsApplied.push(`Removed ${removedSignatures} invalidated signature file(s) from META-INF`);
  }

  // 3. Apply Loader Descriptor Adapter
  const safeModId = sanitizeModId(inspection.modId, inspection.originalFileName);
  const displayName = inspection.modName || safeModId;
  const modVersion = inspection.modVersion || '1.0.0';

  if (targetLoader === 'fabric') {
    if (isDataOrResourceOnly) {
      zip.remove('META-INF/mods.toml');
      zip.remove('META-INF/neoforge.mods.toml');
    }

    const existingFabric = zip.file('fabric.mod.json');
    let fabricJson: Record<string, unknown>;
    if (existingFabric) {
      fabricJson = JSON.parse(await existingFabric.async('string')) as Record<string, unknown>;
    } else {
      fabricJson = {
        schemaVersion: 1,
        id: safeModId,
        version: modVersion,
        name: displayName,
        description: inspection.description || 'Converted data/resource mod package',
        authors: inspection.authors.length > 0 ? inspection.authors : ['Unknown Author'],
        environment: '*'
      };
    }

    const depends =
      fabricJson.depends && typeof fabricJson.depends === 'object'
        ? { ...(fabricJson.depends as Record<string, unknown>) }
        : {};
    depends.minecraft = `~${targetVersion}`;
    if (!depends.fabricloader) {
      depends.fabricloader = '>=0.15.0';
    }
    fabricJson.depends = depends;

    zip.file('fabric.mod.json', JSON.stringify(fabricJson, null, 2) + '\n');
    transformationsApplied.push(`Updated fabric.mod.json minecraft dependency to "~${targetVersion}"`);
  } else if (targetLoader === 'forge' || targetLoader === 'neoforge') {
    const useNeoToml = targetLoader === 'neoforge' && targetNumeric >= 20.5;
    const targetTomlPath = useNeoToml ? 'META-INF/neoforge.mods.toml' : 'META-INF/mods.toml';

    if (isDataOrResourceOnly) {
      zip.remove('fabric.mod.json');
      if (useNeoToml) {
        zip.remove('META-INF/mods.toml');
      } else {
        zip.remove('META-INF/neoforge.mods.toml');
      }
    }

    const existingTomlFile =
      zip.file(targetTomlPath) ||
      zip.file('META-INF/mods.toml') ||
      zip.file('META-INF/neoforge.mods.toml');

    let tomlData: Record<string, unknown>;
    if (existingTomlFile) {
      tomlData = parseToml(await existingTomlFile.async('string')) as Record<string, unknown>;
    } else {
      tomlData = {
        modLoader: isDataOrResourceOnly ? 'lowcodefml' : 'javafml',
        loaderVersion:
          targetLoader === 'neoforge'
            ? isDataOrResourceOnly
              ? '[1,)'
              : '[4,)'
            : getForgeMajorLoaderRange(targetVersion),
        license: 'All Rights Reserved',
        mods: [
          {
            modId: safeModId,
            version: modVersion,
            displayName,
            description: inspection.description || 'Converted data/resource mod package'
          }
        ],
        dependencies: {
          [safeModId]: []
        }
      };
    }

    if (isDataOrResourceOnly) {
      tomlData.modLoader = 'lowcodefml';
      tomlData.loaderVersion = targetLoader === 'neoforge' ? '[1,)' : '[47,)';
    }

    const depsSection =
      tomlData.dependencies && typeof tomlData.dependencies === 'object'
        ? { ...(tomlData.dependencies as Record<string, unknown>) }
        : {};

    const primaryModEntry = Array.isArray(tomlData.mods) && tomlData.mods[0]
      ? (tomlData.mods[0] as Record<string, unknown>)
      : null;
    const depKey =
      (primaryModEntry && typeof primaryModEntry.modId === 'string' && primaryModEntry.modId) ||
      safeModId;

    const currentDeps = Array.isArray(depsSection[depKey])
      ? ([...(depsSection[depKey] as Array<Record<string, unknown>>)])
      : [];

    const mcDepIdx = currentDeps.findIndex((d) => d.modId === 'minecraft');
    const mcDepObj: Record<string, unknown> = {
      modId: 'minecraft',
      ...(useNeoToml ? { type: 'required' } : { mandatory: true }),
      versionRange: `[${targetVersion},)`,
      ordering: 'NONE',
      side: 'BOTH'
    };

    if (mcDepIdx >= 0) {
      currentDeps[mcDepIdx] = { ...currentDeps[mcDepIdx], versionRange: `[${targetVersion},)` };
    } else {
      currentDeps.push(mcDepObj);
    }

    const loaderDepId = targetLoader === 'neoforge' ? 'neoforge' : 'forge';
    const loaderDepIdx = currentDeps.findIndex(
      (d) => d.modId === 'forge' || d.modId === 'neoforge'
    );
    const loaderRange =
      targetLoader === 'neoforge'
        ? getNeoForgeVersionRange(targetVersion)
        : getForgeMajorLoaderRange(targetVersion);
    if (loaderDepIdx >= 0) {
      currentDeps[loaderDepIdx] = {
        ...currentDeps[loaderDepIdx],
        modId: loaderDepId,
        versionRange: loaderRange
      };
    } else {
      currentDeps.push({
        modId: loaderDepId,
        ...(useNeoToml ? { type: 'required' } : { mandatory: true }),
        versionRange: loaderRange,
        ordering: 'NONE',
        side: 'BOTH'
      });
    }

    depsSection[depKey] = currentDeps;
    tomlData.dependencies = depsSection;

    zip.file(targetTomlPath, stringifyToml(tomlData) + '\n');
    transformationsApplied.push(
      `Updated ${targetTomlPath} dependency range for minecraft [${targetVersion},) (${targetLoader})`
    );
  }

  // 4. Update pack.mcmeta if present or if data/assets exist
  const packMcmetaEntry = zip.file('pack.mcmeta');
  if (packMcmetaEntry || inspection.hasDataPackFiles || inspection.hasResourcePackFiles) {
    let packJson: Record<string, unknown> = {
      pack: {
        description: `${displayName} (${targetVersion})`,
        pack_format: targetInfo.resourcePackFormat
      }
    };
    if (packMcmetaEntry) {
      try {
        packJson = JSON.parse(await packMcmetaEntry.async('string')) as Record<string, unknown>;
      } catch {
        // Fallback to clean pack.mcmeta if malformed
      }
    }
    const innerPack =
      packJson.pack && typeof packJson.pack === 'object'
        ? { ...(packJson.pack as Record<string, unknown>) }
        : {};
    innerPack.pack_format = targetInfo.resourcePackFormat;
    if (targetNumeric >= 21 && inspection.hasDataPackFiles && !inspection.hasResourcePackFiles) {
      innerPack.pack_format = targetInfo.dataPackFormat;
    }
    packJson.pack = innerPack;
    zip.file('pack.mcmeta', JSON.stringify(packJson, null, 2) + '\n');
    transformationsApplied.push(
      `Updated pack.mcmeta pack_format to ${innerPack.pack_format} for Minecraft ${targetVersion}`
    );
  }

  // 5. Update META-INF/MANIFEST.MF
  const existingManifest = zip.file('META-INF/MANIFEST.MF');
  let manifestText = existingManifest ? await existingManifest.async('string') : 'Manifest-Version: 1.0\r\n';
  manifestText = manifestText.replace(/\r?\nOnick-Converted-Target:.*$/gm, '').trimEnd();
  manifestText += `\r\nOnick-Converted-Target: ${targetVersion}-${targetLoader}\r\n`;
  zip.file('META-INF/MANIFEST.MF', manifestText);
  transformationsApplied.push('Recorded conversion target header in META-INF/MANIFEST.MF');

  // 6. Rebuild JAR archive
  const outputBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  // 7. Post-build validation (re-open generated JAR and verify integrity + metadata)
  const validationChecks: { label: string; passed: boolean; detail: string }[] = [];
  const verifyZip = await JSZip.loadAsync(outputBuffer, { checkCRC32: true });
  const entryCount = Object.keys(verifyZip.files).length;

  validationChecks.push({
    label: 'JAR ZIP & CRC32 Integrity',
    passed: entryCount > 0,
    detail: `Verified ${entryCount} archive entries with valid CRC32 checksums.`
  });

  if (targetLoader === 'fabric') {
    const fEntry = verifyZip.file('fabric.mod.json');
    let validFabric = false;
    let detail = 'Missing fabric.mod.json';
    if (fEntry) {
      const parsed = JSON.parse(await fEntry.async('string')) as { depends?: { minecraft?: string } };
      validFabric = Boolean(parsed.depends?.minecraft?.includes(targetVersion));
      detail = validFabric
        ? `fabric.mod.json specifies minecraft: "${parsed.depends?.minecraft}"`
        : 'fabric.mod.json missing target minecraft dependency';
    }
    validationChecks.push({ label: 'Fabric Descriptor Schema', passed: validFabric, detail });
    if (!validFabric) throw new Error('Post-build validation failed for fabric.mod.json.');
  } else {
    const expectedPath =
      targetLoader === 'neoforge' && targetNumeric >= 20.5
        ? 'META-INF/neoforge.mods.toml'
        : 'META-INF/mods.toml';
    const tEntry = verifyZip.file(expectedPath);
    let validToml = false;
    let detail = `Missing ${expectedPath}`;
    if (tEntry) {
      const text = await tEntry.async('string');
      parseToml(text);
      validToml = text.includes(targetVersion);
      detail = validToml
        ? `${expectedPath} parsed cleanly and references ${targetVersion}`
        : `${expectedPath} missing ${targetVersion} constraint`;
    }
    validationChecks.push({
      label: `${targetLoader === 'neoforge' ? 'NeoForge' : 'Forge'} TOML Descriptor`,
      passed: validToml,
      detail
    });
    if (!validToml) throw new Error(`Post-build validation failed for ${expectedPath}.`);
  }

  const verifyPack = verifyZip.file('pack.mcmeta');
  if (verifyPack) {
    const pJson = JSON.parse(await verifyPack.async('string')) as { pack?: { pack_format?: number } };
    const formatOk = typeof pJson.pack?.pack_format === 'number';
    validationChecks.push({
      label: 'pack.mcmeta Schema',
      passed: formatOk,
      detail: formatOk
        ? `Valid pack_format=${pJson.pack?.pack_format}`
        : 'Invalid pack.mcmeta structure'
    });
    if (!formatOk) throw new Error('Post-build validation failed for pack.mcmeta.');
  }

  return {
    outputBuffer,
    outputFileName: buildSafeOutputFileName(inspection.originalFileName, targetVersion, targetLoader),
    transformationsApplied,
    validationChecks
  };
}
