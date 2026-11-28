import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Info, Search, ShieldAlert } from 'lucide-react';
import type { AppRoute } from '../components/Navbar.tsx';
import { LoaderIcon } from '../components/OnickLogo.tsx';
import type { MinecraftVersionInfo, ModLoader } from '../types/mod.ts';

interface CapabilityRule {
  id: string;
  title: string;
  scope: string;
  supported: boolean;
  description: string;
}

interface VersionsPageProps {
  versions: MinecraftVersionInfo[];
  onNavigate: (route: AppRoute) => void;
}

export const VersionsPage: React.FC<VersionsPageProps> = ({ versions, onNavigate }) => {
  const [search, setSearch] = useState('');
  const [loaderFilter, setLoaderFilter] = useState<'all' | ModLoader>('all');
  const [supportFilter, setSupportFilter] = useState<'all' | 'metadata_and_pack' | 'inspection_only'>('all');
  const [capabilities, setCapabilities] = useState<CapabilityRule[]>([]);

  useEffect(() => {
    fetch('/api/versions')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.capabilities)) {
          setCapabilities(data.capabilities);
        }
      })
      .catch(() => {});
  }, []);

  const filteredVersions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return versions.filter((v) => {
      if (loaderFilter !== 'all' && !v.availableLoaders.includes(loaderFilter)) return false;
      if (supportFilter !== 'all' && v.engineSupport !== supportFilter) return false;
      if (!q) return true;
      return (
        v.id.toLowerCase().includes(q) ||
        v.label.toLowerCase().includes(q) ||
        v.era.toLowerCase().includes(q) ||
        v.breakingNotes.toLowerCase().includes(q)
      );
    });
  }, [versions, search, loaderFilter, supportFilter]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
            Supported Minecraft Versions &amp; Loaders
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
            Browse our maintained Minecraft Java Edition catalogue. Availability of a Minecraft
            version does not mean every compiled mod can be automatically rewritten—review the
            conversion scope rules below.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/converter')}
          className="onick-cta-button inline-flex min-h-[44px] items-center justify-center whitespace-nowrap shrink-0 rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
        >
          Open Converter
        </button>
      </div>

      {/* Engine Capability Matrix */}
      {capabilities.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-xl font-bold text-white">
            Conversion Engine Capability Matrix
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {capabilities.map((cap) => (
              <div
                key={cap.id}
                className={`rounded-2xl border p-5 ${
                  cap.supported
                    ? 'border-emerald-400/30 bg-emerald-950/20'
                    : 'border-amber-400/25 bg-[#0C0F24]/90'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {cap.supported ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    ) : (
                      <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400" />
                    )}
                    <h3 className="font-display text-base font-bold text-white">{cap.title}</h3>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-semibold ${
                      cap.supported ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {cap.supported ? 'Supported' : 'Blocked Safely'}
                  </span>
                </div>
                <div className="mt-2 font-mono text-xs text-cyan-300">{cap.scope}</div>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{cap.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filter Controls */}
      <section className="mt-10 onick-panel rounded-2xl p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Minecraft version, era, or breaking change..."
              aria-label="Search Minecraft versions"
              className="w-full rounded-xl border border-cyan-400/25 bg-[#060919] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#060919] p-1">
              {(['all', 'forge', 'fabric', 'neoforge'] as const).map((loader) => (
                <button
                  key={loader}
                  type="button"
                  onClick={() => setLoaderFilter(loader)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                    loaderFilter === loader
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {loader === 'all' ? 'All Loaders' : loader}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#060919] p-1">
              {(
                [
                  { id: 'all', label: 'All Tiers' },
                  { id: 'metadata_and_pack', label: 'Migration Eligible' },
                  { id: 'inspection_only', label: 'Inspection Only' }
                ] as const
              ).map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setSupportFilter(tier.id)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    supportFilter === tier.id
                      ? 'bg-purple-500/25 text-purple-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Version Table */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-slate-400">
                <th className="py-3 pr-4 font-semibold">Version</th>
                <th className="py-3 px-4 font-semibold">Era</th>
                <th className="py-3 px-4 font-semibold">Java</th>
                <th className="py-3 px-4 font-semibold">Pack Format (Data / Res)</th>
                <th className="py-3 px-4 font-semibold">Available Loaders</th>
                <th className="py-3 px-4 font-semibold">Engine Tier</th>
                <th className="py-3 pl-4 font-semibold">Technical Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredVersions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-slate-400">
                    No Minecraft versions match the current search or filter criteria.
                  </td>
                </tr>
              ) : (
                filteredVersions.map((ver) => (
                  <tr key={ver.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 pr-4 font-mono font-semibold text-cyan-200">
                      {ver.id}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-300">{ver.era}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-200">
                      Java {ver.javaVersion}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-300">
                      {ver.dataPackFormat} / {ver.resourcePackFormat}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
                        {ver.availableLoaders.map((loader) => (
                          <span key={loader} className="inline-flex items-center gap-1 capitalize">
                            <LoaderIcon loader={loader} className="h-3.5 w-3.5 text-cyan-300" />
                            <span>{loader}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {ver.engineSupport === 'metadata_and_pack' ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Metadata &amp; Pack</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
                          <Info className="h-3.5 w-3.5" />
                          <span>Inspection Only</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 pl-4 text-xs leading-relaxed text-slate-400 max-w-xs">
                      {ver.breakingNotes}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
