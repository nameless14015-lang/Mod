import React from 'react';
import type { AppRoute } from './Navbar.tsx';
import { OnickCrownEmblem } from './OnickLogo.tsx';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const linkClass =
    'text-sm text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer text-left';

  return (
    <footer className="mt-20 border-t border-cyan-400/15 bg-[#050612]/90">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-2.5">
              <OnickCrownEmblem className="h-8 w-8" />
              <span className="font-display text-lg font-bold text-white">
                ONICK MOD CONVERTER
              </span>
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
              Minecraft mod compatibility inspection and deterministic conversion platform for Forge,
              Fabric, and NeoForge. Uploaded JAR archives are inspected statically without execution
              and removed automatically after session retention expires.
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="font-display text-sm font-semibold text-white">Platform</h3>
            <ul className="mt-3 space-y-2.5">
              <li>
                <button type="button" onClick={() => onNavigate('/')} className={linkClass}>
                  Home
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/converter')} className={linkClass}>
                  Mod Converter
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/compiler')} className={linkClass}>
                  Mod Compiler (.zip &rarr; .jar)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/versions')} className={linkClass}>
                  Supported Versions
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/history')} className={linkClass}>
                  Conversion History
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="font-display text-sm font-semibold text-white">Documentation & Transparency</h3>
            <ul className="mt-3 space-y-2.5">
              <li>
                <button type="button" onClick={() => onNavigate('/how-it-works')} className={linkClass}>
                  How It Works & Engine Limits
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/about')} className={linkClass}>
                  About & Compatibility FAQ
                </button>
              </li>
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Not affiliated with Mojang AB, Microsoft, Forge, Fabric, or NeoForged. Always keep backups
              of your Minecraft worlds before testing modified mods.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <span>ONICK MOD CONVERTER · Safe Static Inspection & Verified Migrations</span>
          <span>Local / Session Processing · Zero JAR Execution</span>
        </div>
      </div>
    </footer>
  );
};
