import JSZip from 'jszip';
import type { ModInspectionResult } from '../../src/types/mod.ts';
import { findVersionInfo } from '../data/versions.ts';

const PLURAL_TO_SINGULAR: Array<[string, string]> = [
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

function transformPackDataPath(entryPath: string, targetVersion: string): string {
  if (!entryPath.startsWith('data/')) return entryPath;
  const targetNumeric = Number.parseFloat(targetVersion.replace(/^1\./, ''));
  if (targetNumeric >= 21) {
    for (const [plural, singular] of PLURAL_TO_SINGULAR) {
      if (entryPath.includes(plural)) {
        return entryPath.replace(plural, singular);
      }
    }
  } else {
    // Downgrading 1.21+ singular datapack folders -> 1.20.x plural folders
    for (const [plural, singular] of PLURAL_TO_SINGULAR) {
      if (entryPath.includes(singular)) {
        return entryPath.replace(singular, plural);
      }
    }
  }
  return entryPath;
}

export async function extractPortableAssetsAndDataPack(
  inputBuffer: Buffer,
  inspection: ModInspectionResult,
  targetVersion: string
): Promise<{
  zipBuffer: Buffer;
  fileName: string;
  assetCount: number;
  dataCount: number;
}> {
  const targetInfo = findVersionInfo(targetVersion);
  const resourceFormat = targetInfo?.resourcePackFormat ?? 15;
  const dataFormat = targetInfo?.dataPackFormat ?? 15;

  const sourceZip = await JSZip.loadAsync(inputBuffer, { checkCRC32: true });
  const outZip = new JSZip();

  let assetCount = 0;
  let dataCount = 0;

  for (const entryPath of Object.keys(sourceZip.files)) {
    const entry = sourceZip.files[entryPath];
    if (entry.dir) continue;

    if (entryPath.startsWith('assets/')) {
      const content = await entry.async('nodebuffer');
      outZip.file(entryPath, content);
      assetCount += 1;
    } else if (entryPath.startsWith('data/')) {
      const mappedPath = transformPackDataPath(entryPath, targetVersion);
      const content = await entry.async('nodebuffer');
      outZip.file(mappedPath, content);
      dataCount += 1;
    }
  }

  if (assetCount === 0 && dataCount === 0) {
    throw new Error('This JAR does not contain any portable assets/ or data/ files to extract.');
  }

  outZip.file(
    'pack.mcmeta',
    JSON.stringify(
      {
        pack: {
          pack_format: resourceFormat,
          description: `${inspection.modName || inspection.originalFileName} — Portable Assets & Data (${targetVersion})`
        }
      },
      null,
      2
    ) + '\n'
  );

  const readmeLines = [
    'ONICK MOD CONVERTER — PORTABLE ASSETS & DATA PACK EXPORT',
    '========================================================',
    `Source Archive:       ${inspection.originalFileName}`,
    `Target MC Version:    ${targetVersion} (resource pack_format=${resourceFormat}, data pack_format=${dataFormat})`,
    `Extracted Assets:     ${assetCount} file(s)`,
    `Extracted Data Files: ${dataCount} file(s)`,
    '',
    'IMPORTANT NOTE:',
    '- Compiled Java .class files and Mixin configs were intentionally excluded because',
    '  compiled bytecode cannot be safely ported across incompatible Minecraft/Java versions.',
    '- You can use the extracted textures, models, lang files, and datapack JSON files as',
    '  a resource/data pack or as a clean starting point when porting the mod from source.',
    `Detected Mixin Configs: ${inspection.mixinConfigs.join(', ') || 'None'}`,
    ''
  ];
  outZip.file('PORTING_NOTES.txt', readmeLines.join('\n'));

  const baseName = inspection.originalFileName
    .replace(/\.jar$/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');

  const zipBuffer = await outZip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  return {
    zipBuffer,
    fileName: `${baseName}-${targetVersion}-assets-datapack.zip`,
    assetCount,
    dataCount
  };
}
