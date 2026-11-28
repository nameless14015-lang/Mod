import React from 'react';
import {
  ArrowRight,
  Cpu,
  FileSearch,
  Layers,
  ShieldCheck,
  UploadCloud,
  Zap
} from 'lucide-react';
import type { AppRoute } from '../components/Navbar.tsx';
import { LoaderIcon, OnickCrownEmblem } from '../components/OnickLogo.tsx';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 sm:pt-14">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-cyan-400/25 bg-[#090C22]/85 px-6 py-12 shadow-2xl shadow-purple-950/30 backdrop-blur-xl sm:px-10 sm:py-16 lg:px-14">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-600/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-20 h-80 w-80 rounded-full bg-cyan-500/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto max-w-4xl text-center">
          <div className="animate-hero-rise mx-auto mb-5 flex w-fit items-center gap-3 text-sm font-semibold text-cyan-300">
            <OnickCrownEmblem className="h-10 w-10" />
            <span className="font-display tracking-wide text-white">
              ONICK MOD CONVERTER
            </span>
          </div>

          <h1
            className="animate-hero-rise-delay-1 font-display font-extrabold tracking-tight text-white"
            style={{ fontSize: 'clamp(2.15rem, 4.4vw, 3.85rem)', lineHeight: 1.08, textWrap: 'balance' }}
          >
            MAKE YOUR MODS COMPATIBLE WITH YOUR{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-fuchsia-400 bg-clip-text text-transparent">
              DESIRED VERSION
            </span>
          </h1>

          <p className="animate-hero-rise-delay-2 mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
            Inspect Minecraft mod archives safely, analyze loader and version compatibility across
            Forge, Fabric, and NeoForge, and convert supported mods with verified post-build validation.
          </p>

          <div className="animate-hero-rise-delay-2 mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/converter')}
              className="onick-cta-button inline-flex min-h-[48px] items-center gap-2.5 whitespace-nowrap shrink-0 rounded-2xl px-7 py-3.5 font-display text-base font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <Zap className="h-5 w-5" aria-hidden="true" />
              <span>START CONVERTING</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/versions')}
              className="inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap shrink-0 rounded-2xl border border-cyan-400/30 bg-[#0D1230]/80 px-6 py-3.5 text-sm font-semibold text-cyan-100 transition-colors hover:border-cyan-300/60 hover:bg-cyan-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <span>Check Supported Versions</span>
            </button>
          </div>
        </div>

        {/* Cyber Workflow Preview Deck matching reference layout */}
        <div className="relative z-10 mt-12 rounded-2xl border border-cyan-400/25 bg-[#060818]/90 p-5 sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4 text-xs font-medium text-slate-300">
            <span>01. Upload Mod (.jar)</span>
            <span className="hidden text-cyan-500/60 sm:inline" aria-hidden="true">
              —
            </span>
            <span>02. Review Detected Setup</span>
            <span className="hidden text-cyan-500/60 sm:inline" aria-hidden="true">
              —
            </span>
            <span>03. Analyze &amp; Convert</span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
            <button
              type="button"
              onClick={() => onNavigate('/converter')}
              className="group flex flex-col items-center justify-center rounded-xl border border-dashed border-cyan-400/35 bg-[#0A0F28]/70 px-5 py-7 text-center transition-colors hover:border-cyan-300/70 hover:bg-cyan-500/10 lg:col-span-4"
            >
              <UploadCloud className="h-9 w-9 text-cyan-300 transition-transform group-hover:-translate-y-0.5" />
              <span className="mt-2.5 font-display text-sm font-semibold text-white">
                Click to Upload Mod or Drag &amp; Drop
              </span>
              <span className="mt-1 text-xs text-slate-400">
                Minecraft .jar archives up to 50 MB
              </span>
            </button>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5">
              <div className="rounded-xl border border-white/10 bg-[#0B102B] p-3.5">
                <div className="text-xs text-slate-400">Source Example</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white">
                  1.20.1 · Fabric
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-cyan-300">
                  <LoaderIcon loader="fabric" className="h-3.5 w-3.5" />
                  <span>Auto-inspected descriptor</span>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B102B] p-3.5">
                <div className="text-xs text-slate-400">Target Example</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white">
                  1.21.4 · NeoForge / Forge
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-fuchsia-300">
                  <LoaderIcon loader="neoforge" className="h-3.5 w-3.5" />
                  <span>Honest capability check</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-center lg:col-span-3">
              <button
                type="button"
                onClick={() => onNavigate('/converter')}
                className="onick-cta-button flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 font-display text-sm font-bold text-white"
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                <span>Open Mod Converter</span>
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-400">
                Includes live sample JARs for instant testing
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Core Platform Pillars */}
      <section className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
        <div className="onick-panel rounded-2xl p-6">
          <FileSearch className="h-7 w-7 text-cyan-300" aria-hidden="true" />
          <h2 className="mt-4 font-display text-lg font-bold text-white">
            01. Safe Static Inspection
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Inspects <span className="font-mono text-xs text-cyan-200">fabric.mod.json</span>,{' '}
            <span className="font-mono text-xs text-cyan-200">mods.toml</span>, Mixin configs, and
            Java class headers without ever executing uploaded JARs.
          </p>
        </div>

        <div className="onick-panel rounded-2xl p-6">
          <ShieldCheck className="h-7 w-7 text-emerald-400" aria-hidden="true" />
          <h2 className="mt-4 font-display text-lg font-bold text-white">
            02. Honest Compatibility
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Never generates broken or fake downloads. If compiled bytecode or Mixins block an
            upgrade, you receive a clear diagnostic compatibility report.
          </p>
        </div>

        <div className="onick-panel rounded-2xl p-6">
          <Layers className="h-7 w-7 text-purple-400" aria-hidden="true" />
          <h2 className="mt-4 font-display text-lg font-bold text-white">
            03. Real Pack &amp; Descriptor Migration
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Converts supported data/resource mods and minor-patch metadata mods, including Minecraft
            1.21 plural-to-singular datapack folder migration.
          </p>
        </div>

        <div className="onick-panel rounded-2xl p-6">
          <Cpu className="h-7 w-7 text-sky-400" aria-hidden="true" />
          <h2 className="mt-4 font-display text-lg font-bold text-white">
            04. Isolated Worker Queue
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Server-side job queue tracks real execution stages, validates rebuilt JAR integrity,
            and automatically deletes temporary files after retention expiry.
          </p>
        </div>
      </section>

      {/* Transparent Scope Callout */}
      <section className="mt-12 rounded-2xl border border-purple-500/25 bg-[#0A0D22]/85 p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold text-white">
              Built on technical honesty, not fake version-string swaps
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Compiled Java mods (such as gun, vehicle, or biome mods using Mixins and loader hooks
              like Forge 1.20.1 &rarr; 1.21.4) require source-level code migration because of Java 21,
              Data Components, and loader API changes. ONICK inspects your exact JAR and tells you
              immediately what can be safely converted versus what requires an official mod update.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/how-it-works')}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-purple-400/35 bg-purple-500/10 px-5 py-2.5 text-sm font-semibold text-purple-200 transition-colors hover:border-purple-300/60 hover:bg-purple-500/20"
            >
              Read How Engine Works
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/about')}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10"
            >
              Compatibility FAQ
            </button>
          </div>
        </div>
      </section>
    </main>
  );
};
