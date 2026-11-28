import type { MinecraftVersionInfo, ModLoader } from '../../src/types/mod.ts';

export const MINECRAFT_VERSIONS: MinecraftVersionInfo[] = [
  {
    id: '1.21.5',
    label: 'Minecraft 1.21.5',
    era: 'Modern (1.21+)',
    releaseDate: '2025-03-25',
    javaVersion: 21,
    dataPackFormat: 71,
    resourcePackFormat: 55,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Requires Java 21; introduces updated data component & item model definitions.'
  },
  {
    id: '1.21.4',
    label: 'Minecraft 1.21.4',
    era: 'Modern (1.21+)',
    releaseDate: '2024-12-03',
    javaVersion: 21,
    dataPackFormat: 61,
    resourcePackFormat: 46,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Requires Java 21; introduces new client item model definitions and Pale Garden data.'
  },
  {
    id: '1.21.3',
    label: 'Minecraft 1.21.3',
    era: 'Modern (1.21+)',
    releaseDate: '2024-10-23',
    javaVersion: 21,
    dataPackFormat: 57,
    resourcePackFormat: 42,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Requires Java 21; attribute & entity data format updates over 1.21.1.'
  },
  {
    id: '1.21.1',
    label: 'Minecraft 1.21.1',
    era: 'Modern (1.21+)',
    releaseDate: '2024-08-08',
    javaVersion: 21,
    dataPackFormat: 48,
    resourcePackFormat: 34,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 21 baseline; singular datapack directories (recipe, loot_table, advancement).'
  },
  {
    id: '1.21',
    label: 'Minecraft 1.21',
    era: 'Modern (1.21+)',
    releaseDate: '2024-06-13',
    javaVersion: 21,
    dataPackFormat: 48,
    resourcePackFormat: 34,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 21 baseline; major datapack folder rename from plural to singular.'
  },
  {
    id: '1.20.6',
    label: 'Minecraft 1.20.6',
    era: '1.20 Era',
    releaseDate: '2024-04-29',
    javaVersion: 21,
    dataPackFormat: 41,
    resourcePackFormat: 32,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'First release requiring Java 21; replaced ItemStack NBT with Data Components.'
  },
  {
    id: '1.20.4',
    label: 'Minecraft 1.20.4',
    era: '1.20 Era',
    releaseDate: '2023-12-07',
    javaVersion: 17,
    dataPackFormat: 26,
    resourcePackFormat: 22,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 17; last major pre-Data-Component release widely targeted alongside 1.20.1.'
  },
  {
    id: '1.20.2',
    label: 'Minecraft 1.20.2',
    era: '1.20 Era',
    releaseDate: '2023-09-21',
    javaVersion: 17,
    dataPackFormat: 18,
    resourcePackFormat: 18,
    availableLoaders: ['fabric', 'neoforge', 'forge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 17; network protocol configuration phase changes.'
  },
  {
    id: '1.20.1',
    label: 'Minecraft 1.20.1',
    era: '1.20 Era',
    releaseDate: '2023-06-12',
    javaVersion: 17,
    dataPackFormat: 15,
    resourcePackFormat: 15,
    availableLoaders: ['forge', 'fabric', 'neoforge'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 17; flagship modding version with legacy plural datapack folders.'
  },
  {
    id: '1.20',
    label: 'Minecraft 1.20',
    era: '1.20 Era',
    releaseDate: '2023-06-07',
    javaVersion: 17,
    dataPackFormat: 15,
    resourcePackFormat: 15,
    availableLoaders: ['forge', 'fabric'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 17; shares pack format 15 with 1.20.1.'
  },
  {
    id: '1.19.4',
    label: 'Minecraft 1.19.4',
    era: '1.16–1.19 Era',
    releaseDate: '2023-03-14',
    javaVersion: 17,
    dataPackFormat: 12,
    resourcePackFormat: 13,
    availableLoaders: ['forge', 'fabric'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 17; introduced display entities and damage types data.'
  },
  {
    id: '1.19.2',
    label: 'Minecraft 1.19.2',
    era: '1.16–1.19 Era',
    releaseDate: '2022-08-05',
    javaVersion: 17,
    dataPackFormat: 10,
    resourcePackFormat: 9,
    availableLoaders: ['forge', 'fabric'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 17; popular modding milestone before 1.19.3 creative tab overhaul.'
  },
  {
    id: '1.18.2',
    label: 'Minecraft 1.18.2',
    era: '1.16–1.19 Era',
    releaseDate: '2022-02-28',
    javaVersion: 17,
    dataPackFormat: 9,
    resourcePackFormat: 8,
    availableLoaders: ['forge', 'fabric'],
    engineSupport: 'metadata_and_pack',
    breakingNotes: 'Java 17; introduced Registry Holder/TagKey refactor.'
  },
  {
    id: '1.16.5',
    label: 'Minecraft 1.16.5',
    era: '1.16–1.19 Era',
    releaseDate: '2021-01-15',
    javaVersion: 8,
    dataPackFormat: 6,
    resourcePackFormat: 6,
    availableLoaders: ['forge', 'fabric'],
    engineSupport: 'inspection_only',
    breakingNotes: 'Java 8 baseline with official Mojang mappings introduced in 1.17+.'
  },
  {
    id: '1.12.2',
    label: 'Minecraft 1.12.2',
    era: 'Legacy (≤1.12.2)',
    releaseDate: '2017-09-18',
    javaVersion: 8,
    dataPackFormat: 3,
    resourcePackFormat: 3,
    availableLoaders: ['forge'],
    engineSupport: 'inspection_only',
    breakingNotes: 'Legacy Forge (mcmod.info), pre-Flattening numeric IDs; inspection & analysis only.'
  },
  {
    id: '1.8.9',
    label: 'Minecraft 1.8.9',
    era: 'Legacy (≤1.12.2)',
    releaseDate: '2015-12-09',
    javaVersion: 8,
    dataPackFormat: 1,
    resourcePackFormat: 1,
    availableLoaders: ['forge'],
    engineSupport: 'inspection_only',
    breakingNotes: 'Legacy Java 8 Forge architecture; inspection & analysis only.'
  },
  {
    id: '1.7.10',
    label: 'Minecraft 1.7.10',
    era: 'Legacy (≤1.12.2)',
    releaseDate: '2014-06-26',
    javaVersion: 8,
    dataPackFormat: 1,
    resourcePackFormat: 1,
    availableLoaders: ['forge'],
    engineSupport: 'inspection_only',
    breakingNotes: 'Legacy Java 8 Forge pre-blockstate engine; inspection & analysis only.'
  }
];

export function findVersionInfo(versionId: string): MinecraftVersionInfo | undefined {
  return MINECRAFT_VERSIONS.find((v) => v.id === versionId);
}

/**
 * Minor-compatible patch groups where compiled Java mods WITHOUT mixins
 * and WITHOUT breaking API hooks can safely receive metadata & pack updates
 * (user should still test in-game).
 */
export const MINOR_COMPATIBLE_WINDOWS: string[][] = [
  ['1.21', '1.21.1'],
  ['1.21.3', '1.21.4'],
  ['1.20', '1.20.1'],
  ['1.20.2', '1.20.4']
];

export function areInSameMinorWindow(sourceVersion: string, targetVersion: string): boolean {
  return MINOR_COMPATIBLE_WINDOWS.some(
    (group) => group.includes(sourceVersion) && group.includes(targetVersion)
  );
}

export function isLoaderAvailableForVersion(versionId: string, loader: ModLoader): boolean {
  const info = findVersionInfo(versionId);
  return info ? info.availableLoaders.includes(loader) : false;
}
