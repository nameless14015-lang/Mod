import JSZip from 'jszip';

export type SampleModId = 'sample-fabric-datapack' | 'sample-forge-compiled';

export interface SampleModDescriptor {
  id: SampleModId;
  fileName: string;
  title: string;
  subtitle: string;
  expectedOutcome: string;
}

export const SAMPLE_MODS: SampleModDescriptor[] = [
  {
    id: 'sample-fabric-datapack',
    fileName: 'onick-cyber-ores-datapack-1.20.1-fabric.jar',
    title: 'Sample Data/Resource Mod (1.20.1 Fabric)',
    subtitle: 'Zero compiled .class files · Includes recipes, item tags & pack.mcmeta',
    expectedOutcome: 'Supports real conversion to 1.21.4 (Fabric, Forge, or NeoForge)'
  },
  {
    id: 'sample-forge-compiled',
    fileName: 'onick-tactical-arsenal-1.20.1-forge.jar',
    title: 'Sample Compiled Java + Mixin Mod (1.20.1 Forge)',
    subtitle: 'Includes Java 17 .class bytecode + Mixin config + Forge mods.toml',
    expectedOutcome: 'Triggers honest incompatibility report when targeting 1.21.4'
  }
];

function createMinimalJava17ClassBytes(): Buffer {
  // Valid minimal Java 17 classfile magic header + major version 61 (0x003D)
  // Used safely for static bytecode version inspection only (never executed)
  const buf = Buffer.alloc(16);
  buf[0] = 0xca;
  buf[1] = 0xfe;
  buf[2] = 0xba;
  buf[3] = 0xbe;
  buf[4] = 0x00; // minor high
  buf[5] = 0x00; // minor low
  buf[6] = 0x00; // major high
  buf[7] = 0x3d; // major 61 = Java 17
  return buf;
}

export async function generateSampleModJar(sampleId: SampleModId): Promise<{
  fileName: string;
  buffer: Buffer;
}> {
  const zip = new JSZip();

  if (sampleId === 'sample-fabric-datapack') {
    zip.file(
      'META-INF/MANIFEST.MF',
      'Manifest-Version: 1.0\r\nImplementation-Title: Onick Cyber Ores\r\nImplementation-Version: 1.2.0\r\n\r\n'
    );
    zip.file(
      'fabric.mod.json',
      JSON.stringify(
        {
          schemaVersion: 1,
          id: 'onick_cyber_ores',
          version: '1.2.0',
          name: 'Onick Cyber Ores (Data Mod)',
          description: 'Sample data-driven recipe and tag mod for testing real 1.20.1 -> 1.21.4 migration.',
          authors: ['ONICK Test Suite'],
          environment: '*',
          depends: {
            fabricloader: '>=0.14.21',
            minecraft: '~1.20.1'
          }
        },
        null,
        2
      ) + '\n'
    );
    zip.file(
      'pack.mcmeta',
      JSON.stringify(
        {
          pack: {
            pack_format: 15,
            description: 'Onick Cyber Ores Data & Resources'
          }
        },
        null,
        2
      ) + '\n'
    );
    zip.file(
      'data/onick_cyber_ores/recipes/neon_ingot.json',
      JSON.stringify(
        {
          type: 'minecraft:smelting',
          ingredient: { item: 'minecraft:amethyst_shard' },
          result: 'minecraft:echo_shard',
          experience: 0.7,
          cookingtime: 200
        },
        null,
        2
      ) + '\n'
    );
    zip.file(
      'data/onick_cyber_ores/tags/items/neon_conductors.json',
      JSON.stringify(
        {
          replace: false,
          values: ['minecraft:amethyst_shard', 'minecraft:echo_shard']
        },
        null,
        2
      ) + '\n'
    );
    zip.file(
      'assets/onick_cyber_ores/lang/en_us.json',
      JSON.stringify({ 'pack.onick_cyber_ores.title': 'Onick Cyber Ores' }, null, 2) + '\n'
    );

    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return {
      fileName: 'onick-cyber-ores-datapack-1.20.1-fabric.jar',
      buffer
    };
  }

  // sample-forge-compiled
  zip.file(
    'META-INF/MANIFEST.MF',
    'Manifest-Version: 1.0\r\nMixinConfigs: tactical_arsenal.mixins.json\r\nImplementation-Version: 2.4.1\r\n\r\n'
  );
  zip.file(
    'META-INF/mods.toml',
    `modLoader="javafml"
loaderVersion="[47,)"
license="MIT"

[[mods]]
modId="tactical_arsenal"
version="2.4.1"
displayName="Tactical Arsenal (Compiled Sample)"
authors="ONICK Test Suite"
description='''Sample compiled Forge 1.20.1 mod with Mixins for testing compatibility diagnostics.'''

[[dependencies.tactical_arsenal]]
modId="forge"
mandatory=true
versionRange="[47.1.0,)"
ordering="NONE"
side="BOTH"

[[dependencies.tactical_arsenal]]
modId="minecraft"
mandatory=true
versionRange="[1.20.1,1.20.2)"
ordering="NONE"
side="BOTH"
`
  );
  zip.file(
    'tactical_arsenal.mixins.json',
    JSON.stringify(
      {
        required: true,
        minVersion: '0.8',
        package: 'com.onick.tactical.mixin',
        compatibilityLevel: 'JAVA_17',
        mixins: ['ItemRendererMixin', 'PlayerEntityMixin']
      },
      null,
      2
    ) + '\n'
  );
  zip.file(
    'pack.mcmeta',
    JSON.stringify({ pack: { pack_format: 15, description: 'Tactical Arsenal Resources' } }, null, 2) + '\n'
  );
  const classBytes = createMinimalJava17ClassBytes();
  zip.file('com/onick/tactical/TacticalArsenalMod.class', classBytes);
  zip.file('com/onick/tactical/mixin/ItemRendererMixin.class', classBytes);
  zip.file('net/minecraftforge/client/ExampleHook.class', classBytes);

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return {
    fileName: 'onick-tactical-arsenal-1.20.1-forge.jar',
    buffer
  };
}
