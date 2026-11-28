import React from 'react';
import { CheckCircle2, FileCode2, Layers, Lock, ShieldAlert, Workflow } from 'lucide-react';
import type { AppRoute } from '../components/Navbar.tsx';

interface HowItWorksPageProps {
  onNavigate: (route: AppRoute) => void;
}

const STAGES = [
  {
    step: '01',
    title: 'Upload & Zip-Safety Validation',
    description:
      'Checks .jar extension, 50 MB file size ceiling, ZIP magic header bytes, CRC32 integrity, entry count limits, and Zip-Slip path traversal guards before anything is read.'
  },
  {
    step: '02',
    title: 'Static Mod Metadata Inspection',
    description:
      'Parses fabric.mod.json, META-INF/mods.toml, META-INF/neoforge.mods.toml, mcmod.info, MANIFEST.MF, and Java .class header major versions without executing any mod code.'
  },
  {
    step: '03',
    title: 'Dependency & Mixin Analysis',
    description:
      'Detects Mixin configuration files (*.mixins.json), embedded JAR-in-JAR libraries, mapping style hints (Intermediary vs SRG/Mojmap), and datapack/resourcepack folder layouts.'
  },
  {
    step: '04',
    title: 'Capability Registry Evaluation',
    description:
      'Compares the inspected archive against tested transformation rules. If compiled bytecode, Mixins, or cross-loader APIs make conversion unsafe, the pipeline halts and emits a Compatibility Report.'
  },
  {
    step: '05',
    title: 'Deterministic Transformations',
    description:
      'When compatible, updates loader descriptors via JSON/TOML adapters, aligns pack.mcmeta pack_format, migrates 1.21 plural datapack folders (recipes -> recipe), and cleans invalidated signatures.'
  },
  {
    step: '06',
    title: 'Post-Build Archive Validation',
    description:
      'Re-opens the newly generated .jar archive, verifies ZIP CRC32 checksums, and re-parses the target descriptor and pack.mcmeta schemas before unlocking the download link.'
  }
];

export const HowItWorksPage: React.FC<HowItWorksPageProps> = ({ onNavigate }) => {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="border-b border-white/10 pb-6">
        <h1 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
          How the Conversion Engine Works
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
          Understanding why some Minecraft mods convert cleanly while compiled code mods require
          author updates or source-level porting.
        </p>
      </div>

      {/* 6 Pipeline Stages */}
      <section className="mt-8">
        <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
          <Workflow className="h-4 w-4" />
          <span>Six-Stage Server Worker Pipeline</span>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {STAGES.map((stage) => (
            <div key={stage.step} className="onick-panel rounded-2xl p-5">
              <div className="font-mono text-xs font-semibold text-fuchsia-300">
                Stage {stage.step}
              </div>
              <h2 className="mt-1.5 font-display text-base font-bold text-white">
                {stage.title}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">{stage.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* What works vs What is blocked */}
      <section className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-950/15 p-6">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            <h2 className="font-display text-lg font-bold text-white">
              What Can Be Converted Automatically
            </h2>
          </div>
          <ul className="mt-4 space-y-3 text-sm text-slate-300">
            <li className="flex items-start gap-2.5">
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <strong className="text-white">Data &amp; Resource Mod JARs (0 .class files):</strong>{' '}
                Mods packaging recipes, loot tables, tags, worldgen JSON, or textures can convert
                across 1.18.2–1.21.5 and even between Fabric, Forge (<span className="font-mono text-xs">lowcodefml</span>), and NeoForge.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <strong className="text-white">Same-Loader Minor Patch Windows:</strong> Compiled mods
                with zero Mixin configs inside compatible patch families (e.g. 1.21 &rarr; 1.21.1 or
                1.20.2 &rarr; 1.20.4) receive safe descriptor and <span className="font-mono text-xs">pack.mcmeta</span> alignment.
              </span>
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-amber-400/30 bg-[#130E22]/85 p-6">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-white">
              Why Compiled Cross-Major / Cross-Loader Mods Stop Safely
            </h2>
          </div>
          <ul className="mt-4 space-y-3 text-sm text-slate-300">
            <li className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong className="text-white">Loader &amp; Mapping Boundaries:</strong> Forge,
                NeoForge, and Fabric use incompatible event buses, registry hooks, and bytecode
                mappings (SRG/Mojmap vs Intermediary).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong className="text-white">Java 21 &amp; 1.20.5+ Data Components:</strong> Upgrading
                compiled 1.20.1 mods (such as Vics Point Blank) to 1.21.4 requires rewriting ItemStack
                NBT code to Data Components and updating Mixin targets from source code.
              </span>
            </li>
          </ul>
        </div>
      </section>

      <div className="mt-10 flex justify-center">
        <button
          type="button"
          onClick={() => onNavigate('/converter')}
          className="onick-cta-button inline-flex min-h-[46px] items-center rounded-xl px-7 py-3 font-display text-sm font-bold text-white"
        >
          Inspect &amp; Test Your Mod Now
        </button>
      </div>
    </main>
  );
};
