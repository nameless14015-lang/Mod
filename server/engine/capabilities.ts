import type {
  CompatibilityAnalysis,
  CompatibilityFinding,
  ModInspectionResult,
  ModLoader
} from '../../src/types/mod.ts';
import {
  areInSameMinorWindow,
  findVersionInfo,
  isLoaderAvailableForVersion
} from '../data/versions.ts';

export interface CapabilityRuleSummary {
  id: string;
  title: string;
  scope: string;
  supported: boolean;
  description: string;
}

export const ENGINE_CAPABILITY_REGISTRY: CapabilityRuleSummary[] = [
  {
    id: 'DATAPACK_RESOURCE_MOD_MIGRATION',
    title: 'Data & Resource Mod Migration (Zero Compiled Bytecode)',
    scope: '1.18.2 – 1.21.5 · Forge, Fabric, NeoForge',
    supported: true,
    description:
      'Converts data-driven and asset-only mod JARs (0 .class files, 0 Mixins) by regenerating loader descriptors, updating pack_format, and migrating 1.21 plural datapack folders (recipes -> recipe, tags/items -> tags/item, etc.).'
  },
  {
    id: 'MINOR_PATCH_METADATA_ADAPTER',
    title: 'Same-Loader Minor Patch Adapter (No Mixins)',
    scope: 'Within 1.20–1.20.1, 1.20.2–1.20.4, 1.21–1.21.1, 1.21.3–1.21.4',
    supported: true,
    description:
      'Updates version constraints, pack.mcmeta, and manifest headers for same-loader compiled mods within a single Java & API compatibility window when no Mixins or embedded JiJ incompatibilities are detected.'
  },
  {
    id: 'CROSS_LOADER_COMPILED_MOD',
    title: 'Cross-Loader Compiled Java Mod Porting (e.g. Forge <-> Fabric)',
    scope: 'All versions with compiled .class files',
    supported: false,
    description:
      'Blocked safely. Loader APIs (events, registries, networking, capability/component systems) and bytecode mappings (SRG/Mojmap vs Intermediary) are incompatible without source-level refactoring and Gradle recompilation.'
  },
  {
    id: 'BREAKING_MAJOR_COMPILED_MOD',
    title: 'Cross-Major Compiled Mod Migration (e.g. 1.20.1 -> 1.21.4)',
    scope: 'Java 8/17 <-> Java 21, 1.20.5+ Data Components, Mixin mods',
    supported: false,
    description:
      'Blocked safely. Compiled bytecode and Mixin injectors targeting older Minecraft internals (such as ItemStack NBT prior to 1.20.5 Data Components) cannot be safely rewritten without source code.'
  }
];

export function analyzeCompatibility(
  inspection: ModInspectionResult,
  sourceVersion: string,
  sourceLoader: ModLoader,
  targetVersion: string,
  targetLoader: ModLoader
): CompatibilityAnalysis {
  const findings: CompatibilityFinding[] = [];
  const sourceInfo = findVersionInfo(sourceVersion);
  const targetInfo = findVersionInfo(targetVersion);

  if (!sourceInfo || !targetInfo) {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'UNKNOWN_VERSION',
      summary: 'Unsupported or unrecognized Minecraft version selected.',
      blockerReason: `Version catalogue does not contain conversion metadata for ${!sourceInfo ? sourceVersion : targetVersion}.`,
      plannedTransformations: [],
      findings: [
        {
          code: 'VERSION_UNLISTED',
          severity: 'blocker',
          title: 'Version not in verified catalogue',
          detail: `Selected version (${sourceVersion} -> ${targetVersion}) is outside the maintained catalogue.`
        }
      ],
      recommendedActions: ['Choose a verified Minecraft version from the catalogue.']
    };
  }

  // Check if target loader exists for target Minecraft version
  if (!isLoaderAvailableForVersion(targetVersion, targetLoader)) {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'LOADER_UNAVAILABLE_FOR_VERSION',
      summary: `${targetLoader.toUpperCase()} is not supported on Minecraft ${targetVersion}.`,
      blockerReason: `${targetLoader} does not target Minecraft ${targetVersion} in our verified loader matrix.`,
      plannedTransformations: [],
      findings: [
        {
          code: 'LOADER_VERSION_MISMATCH',
          severity: 'blocker',
          title: 'Target loader unavailable for target version',
          detail: `Available loaders for ${targetVersion}: ${targetInfo.availableLoaders.join(', ')}.`
        }
      ],
      recommendedActions: [
        `Select one of the supported loaders for ${targetVersion}: ${targetInfo.availableLoaders.join(', ')}.`
      ]
    };
  }

  // Check same source and target
  if (sourceVersion === targetVersion && sourceLoader === targetLoader) {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'IDENTICAL_SOURCE_AND_TARGET',
      summary: 'Source and target configuration are identical.',
      blockerReason: `The uploaded mod is already configured for Minecraft ${targetVersion} (${targetLoader}). No conversion is needed.`,
      plannedTransformations: [],
      findings: [
        {
          code: 'NO_OP_TARGET',
          severity: 'blocker',
          title: 'Identical source and target setup',
          detail: `Both source and target are set to ${targetVersion} · ${targetLoader}.`
        }
      ],
      recommendedActions: ['Select a different target Minecraft version or loader to run compatibility analysis.']
    };
  }

  // Check detected loader mismatch warning
  if (
    inspection.detectedLoader !== 'unknown' &&
    inspection.detectedLoader !== 'quilt' &&
    inspection.detectedLoader !== sourceLoader
  ) {
    findings.push({
      code: 'SOURCE_LOADER_OVERRIDE',
      severity: 'warning',
      title: 'Selected source loader differs from detected metadata',
      detail: `JAR metadata indicates "${inspection.detectedLoader}", while source loader is set to "${sourceLoader}".`
    });
  }

  if (inspection.detectedLoader === 'quilt') {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'UNSUPPORTED_QUILT_MOD',
      summary: 'Quilt mods (quilt.mod.json) are not supported for conversion.',
      blockerReason: 'Detected Quilt mod descriptor (quilt.mod.json). Only Forge, Fabric, and NeoForge descriptors are supported.',
      plannedTransformations: [],
      findings: [
        ...findings,
        {
          code: 'QUILT_DETECTED',
          severity: 'blocker',
          title: 'Quilt loader metadata detected',
          detail: 'Quilt QSL APIs and metadata schemas are outside the conversion engine capability.'
        }
      ],
      recommendedActions: ['Download an official Fabric or Forge release of this mod from Modrinth or CurseForge.']
    };
  }

  if (inspection.metadataFiles.length === 0) {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'MISSING_MOD_METADATA',
      summary: 'No recognized Minecraft mod metadata found inside this JAR.',
      blockerReason:
        'Could not locate fabric.mod.json, META-INF/mods.toml, META-INF/neoforge.mods.toml, or mcmod.info. This may be a library JAR, shader, or non-mod archive.',
      plannedTransformations: [],
      findings: [
        {
          code: 'NO_DESCRIPTOR',
          severity: 'blocker',
          title: 'Missing loader descriptor',
          detail: 'Valid mod descriptors are required before any compatibility migration can run.'
        }
      ],
      recommendedActions: ['Verify you uploaded the mod .jar itself rather than a library dependency or modpack zip.']
    };
  }

  const isDataOrResourceOnly =
    inspection.classFileCount === 0 && inspection.mixinConfigs.length === 0;

  if (isDataOrResourceOnly) {
    findings.push({
      code: 'ZERO_BYTECODE_MOD',
      severity: 'pass',
      title: 'Pure data/resource mod detected (0 compiled .class files)',
      detail: 'No compiled Java classes or Mixin configurations were found, making descriptor and pack migration safe.'
    });

    if (sourceInfo.engineSupport !== 'metadata_and_pack' || targetInfo.engineSupport !== 'metadata_and_pack') {
      return {
        supported: false,
        supportLevel: 'not_supported',
        ruleId: 'LEGACY_ERA_UNSUPPORTED',
        summary: `Legacy target or source (${sourceVersion} -> ${targetVersion}) is inspection-only.`,
        blockerReason: `Versions earlier than 1.18.2 use legacy registry/blockstate schemas that are outside the automated pack migration window.`,
        plannedTransformations: [],
        findings: [
          ...findings,
          {
            code: 'LEGACY_PACK_BOUNDARY',
            severity: 'blocker',
            title: 'Legacy Minecraft version outside migration window',
            detail: `Automated pack & descriptor migration supports 1.18.2 through 1.21.5.`
          }
        ],
        recommendedActions: ['Update datapack/resourcepack definitions manually for pre-1.18.2 targets.']
      };
    }

    const plannedTransformations: string[] = [];
    if (sourceLoader !== targetLoader) {
      plannedTransformations.push(
        `Generate ${targetLoader} descriptor metadata from inspected mod ID (${inspection.modId || 'mod'})`
      );
    } else {
      plannedTransformations.push(
        `Update ${targetLoader} Minecraft dependency constraint to target ${targetVersion}`
      );
    }

    if (inspection.hasResourcePackFiles || inspection.hasDataPackFiles || inspection.packFormat !== null) {
      plannedTransformations.push(
        `Update pack.mcmeta pack_format to ${targetInfo.resourcePackFormat} (for ${targetVersion})`
      );
    }

    const sourceNumeric = Number.parseFloat(sourceVersion.replace(/^1\./, ''));
    const targetNumeric = Number.parseFloat(targetVersion.replace(/^1\./, ''));
    if (
      (sourceNumeric < 21 && targetNumeric >= 21 && inspection.hasDataPackFiles) ||
      (targetNumeric >= 21 && inspection.hasLegacyDataFolders)
    ) {
      plannedTransformations.push(
        'Migrate Minecraft 1.21 datapack directories from plural to singular (recipes -> recipe, loot_tables -> loot_table, tags/items -> tags/item, etc.)'
      );
    }

    if (inspection.isSignedJar) {
      plannedTransformations.push('Remove invalidated cryptographic signature entries from META-INF');
    }

    findings.push({
      code: 'ADAPTER_READY',
      severity: 'info',
      title: 'Metadata & Pack Migration Adapter matched',
      detail: `All ${plannedTransformations.length} transformations are deterministic and verified.`
    });

    return {
      supported: true,
      supportLevel: 'full_supported',
      ruleId: 'DATAPACK_RESOURCE_MOD_MIGRATION',
      summary: `Supported: Data/Resource mod migration from ${sourceVersion} (${sourceLoader}) to ${targetVersion} (${targetLoader}).`,
      blockerReason: null,
      plannedTransformations,
      findings,
      recommendedActions: []
    };
  }

  // Compiled Java mod checks (classFileCount > 0 or mixins present)
  findings.push({
    code: 'COMPILED_CLASSES_FOUND',
    severity: 'info',
    title: `Compiled Java bytecode detected (${inspection.classFileCount} .class files)`,
    detail: `Required Java runtime: Java ${inspection.requiredJavaVersion ?? 'unknown'} · Mapping style: ${inspection.mappingHint}.`
  });

  if (inspection.mixinConfigs.length > 0) {
    findings.push({
      code: 'MIXINS_DETECTED',
      severity: 'blocker',
      title: `Mixin configurations detected (${inspection.mixinConfigs.join(', ')})`,
      detail:
        'Mixin bytecode injections hook directly into internal Minecraft methods/fields whose signatures and mappings shift between releases.'
    });
  }

  if (inspection.hasEmbeddedJars) {
    findings.push({
      code: 'EMBEDDED_JIJ',
      severity: 'warning',
      title: `Embedded JAR-in-JAR libraries (${inspection.embeddedJarCount})`,
      detail: 'Nested dependencies inside META-INF/jars may have their own version constraints.'
    });
  }

  // Cross-loader compiled mod -> ALWAYS blocked honestly
  if (sourceLoader !== targetLoader) {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'CROSS_LOADER_COMPILED_MOD',
      summary: `Cannot convert compiled ${sourceLoader.toUpperCase()} mod to ${targetLoader.toUpperCase()}.`,
      blockerReason: `This mod contains ${inspection.classFileCount} compiled Java class files built against ${sourceLoader.toUpperCase()} APIs. Cross-loader porting (${sourceLoader} -> ${targetLoader}) cannot be safely automated without source code refactoring and loader-specific recompilation.`,
      plannedTransformations: [],
      findings: [
        ...findings,
        {
          code: 'LOADER_API_INCOMPATIBLE',
          severity: 'blocker',
          title: 'Incompatible mod loader APIs & bytecode mappings',
          detail: `${sourceLoader} and ${targetLoader} use distinct registration lifecycles, event buses, and obfuscation mappings.`
        }
      ],
      recommendedActions: [
        `Check Modrinth or CurseForge for an official ${targetLoader.toUpperCase()} build of ${inspection.modName || 'this mod'}.`,
        targetLoader === 'neoforge' && sourceLoader === 'fabric'
          ? 'If playing on Forge/NeoForge 1.20.1/1.21.1, check whether Sinytra Connector supports this specific Fabric mod.'
          : 'Do not rename or edit loader metadata manually—it will crash the game on startup.'
      ]
    };
  }

  // Same-loader compiled mod with Mixins -> Blocked across version changes
  if (inspection.mixinConfigs.length > 0) {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'COMPILED_MIXIN_UNSUPPORTED',
      summary: `Mod uses Mixins (${inspection.mixinConfigs.length} config) and cannot be safely auto-converted from ${sourceVersion} to ${targetVersion}.`,
      blockerReason: `Detected Mixin configuration(s): ${inspection.mixinConfigs.join(', ')}. Automated bytecode/metadata rewriting cannot guarantee Mixin injection targets remain valid in Minecraft ${targetVersion}.`,
      plannedTransformations: [],
      findings,
      recommendedActions: [
        `Search for an official Minecraft ${targetVersion} (${targetLoader}) release from the mod author.`,
        'If the mod is open-source, update build.gradle/gradle.properties and recompile against target mappings.'
      ]
    };
  }

  // Check Java version jump (e.g., Java 17 -> Java 21 at 1.20.5+)
  if (sourceInfo.javaVersion !== targetInfo.javaVersion) {
    findings.push({
      code: 'JAVA_RUNTIME_SHIFT',
      severity: 'blocker',
      title: `Java runtime mismatch (Java ${sourceInfo.javaVersion} -> Java ${targetInfo.javaVersion})`,
      detail: `Minecraft ${sourceVersion} targets Java ${sourceInfo.javaVersion}, whereas ${targetVersion} requires Java ${targetInfo.javaVersion} and includes major internal API rewrites.`
    });
  }

  // Check if within verified minor compatibility window
  if (!areInSameMinorWindow(sourceVersion, targetVersion)) {
    return {
      supported: false,
      supportLevel: 'not_supported',
      ruleId: 'BREAKING_MAJOR_COMPILED_MOD',
      summary: `Compiled ${sourceLoader.toUpperCase()} mod cannot be safely auto-converted from ${sourceVersion} to ${targetVersion}.`,
      blockerReason: `Minecraft ${sourceVersion} -> ${targetVersion} crosses a breaking game update boundary (${targetInfo.breakingNotes}). Compiled Java classes (${inspection.classFileCount} files) require source-level API migration and recompilation.`,
      plannedTransformations: [],
      findings: [
        ...findings,
        {
          code: 'BREAKING_VERSION_BOUNDARY',
          severity: 'blocker',
          title: 'Breaking Minecraft version boundary',
          detail: targetInfo.breakingNotes
        }
      ],
      recommendedActions: [
        `Download an official ${targetVersion} ${targetLoader} release of ${inspection.modName || 'this mod'} if available.`,
        'Review our Supported Versions page to see which minor-patch and data-mod conversions are supported.'
      ]
    };
  }

  // Same loader, zero mixins, same minor compatibility window!
  const plannedTransformations = [
    `Update ${targetLoader} descriptor Minecraft version constraint to include ${targetVersion}`,
    `Update pack.mcmeta pack_format to ${targetInfo.resourcePackFormat} if present`,
    'Record ONICK conversion metadata in META-INF/MANIFEST.MF'
  ];

  if (inspection.isSignedJar) {
    plannedTransformations.push('Remove invalidated JAR signature files from META-INF');
  }

  findings.push({
    code: 'MINOR_WINDOW_COMPATIBLE',
    severity: 'pass',
    title: 'Compatible minor-patch window with zero Mixins',
    detail: `${sourceVersion} and ${targetVersion} share Java ${targetInfo.javaVersion} and compatible loader metadata structures.`
  });

  return {
    supported: true,
    supportLevel: 'full_supported',
    ruleId: 'MINOR_PATCH_METADATA_ADAPTER',
    summary: `Supported: Same-loader minor-patch migration from ${sourceVersion} to ${targetVersion} (${targetLoader}).`,
    blockerReason: null,
    plannedTransformations,
    findings,
    recommendedActions: [
      'Always test the converted JAR in a clean test profile/world backup before adding to a main save.'
    ]
  };
}
