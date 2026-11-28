import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Check } from 'lucide-react';
import type { MinecraftVersionInfo, VersionEra } from '../types/mod.ts';

interface VersionSelectorProps {
  id: string;
  label: string;
  versions: MinecraftVersionInfo[];
  value: string;
  onChange: (versionId: string) => void;
  disabled?: boolean;
  showSupportHint?: boolean;
}

const ERA_ORDER: VersionEra[] = [
  'Modern (1.21+)',
  '1.20 Era',
  '1.16–1.19 Era',
  'Legacy (≤1.12.2)'
];

export const VersionSelector: React.FC<VersionSelectorProps> = ({
  id,
  label,
  versions,
  value,
  onChange,
  disabled = false,
  showSupportHint = true
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => searchInputRef.current?.focus(), 30);
    } else {
      setQuery('');
    }
  }, [open]);

  const selectedVersion = useMemo(
    () => versions.find((v) => v.id === value) ?? null,
    [versions, value]
  );

  const groupedVersions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? versions.filter(
          (v) =>
            v.id.toLowerCase().includes(q) ||
            v.label.toLowerCase().includes(q) ||
            v.era.toLowerCase().includes(q)
        )
      : versions;

    return ERA_ORDER.map((era) => ({
      era,
      items: filtered.filter((v) => v.era === era)
    })).filter((g) => g.items.length > 0);
  }, [versions, query]);

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-slate-300">
        {label}
      </label>

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl border border-cyan-400/25 bg-[#070A1B]/90 px-3.5 py-2.5 text-left text-sm text-white transition-colors hover:border-cyan-400/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 truncate">
            <span className="font-mono font-semibold text-cyan-200">{value}</span>
            {selectedVersion && (
              <span className="truncate text-xs text-slate-400">
                Java {selectedVersion.javaVersion}
                {showSupportHint
                  ? ` · ${
                      selectedVersion.engineSupport === 'metadata_and_pack'
                        ? 'Pack/Metadata Engine'
                        : 'Inspection Only'
                    }`
                  : ''}
              </span>
            )}
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 z-30 mt-2 overflow-hidden rounded-xl border border-cyan-400/35 bg-[#090C22] shadow-2xl shadow-black/80"
        >
          <div className="border-b border-white/10 p-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search version (e.g. 1.21.4, 1.20.1, Legacy)..."
                className="w-full rounded-lg border border-white/10 bg-[#050714] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto p-1.5">
            {groupedVersions.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-400">
                No Minecraft version matches &ldquo;{query}&rdquo;.
              </p>
            ) : (
              groupedVersions.map((group) => (
                <div key={group.era} className="mb-2 last:mb-0">
                  <div className="px-2.5 py-1 text-[11px] font-semibold text-purple-300">
                    {group.era}
                  </div>
                  {group.items.map((ver) => {
                    const isSelected = ver.id === value;
                    return (
                      <button
                        key={ver.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onChange(ver.id);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                          isSelected
                            ? 'bg-cyan-500/15 text-cyan-200'
                            : 'text-slate-200 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono font-semibold">{ver.id}</span>
                          <span className="text-slate-400">·</span>
                          <span className="truncate text-slate-400">
                            Java {ver.javaVersion} ·{' '}
                            {ver.engineSupport === 'metadata_and_pack'
                              ? 'Metadata & Pack Supported'
                              : 'Inspection Only'}
                          </span>
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-cyan-300" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
