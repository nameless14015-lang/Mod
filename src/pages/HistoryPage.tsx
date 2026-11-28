import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  ShieldAlert,
  Trash2,
  XCircle
} from 'lucide-react';
import type { AppRoute } from '../components/Navbar.tsx';
import type { LocalHistoryItem } from '../types/mod.ts';
import { clearLocalHistory, loadLocalHistory } from '../utils/historyStorage.ts';

interface HistoryPageProps {
  onNavigate: (route: AppRoute) => void;
  refreshTrigger?: number;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ onNavigate }) => {
  const [items, setItems] = useState<LocalHistoryItem[]>(() => loadLocalHistory());
  const [filter, setFilter] = useState<'all' | 'succeeded' | 'incompatible'>('all');

  const handleClear = () => {
    clearLocalHistory();
    setItems([]);
  };

  const filtered = items.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'succeeded') return item.status === 'succeeded';
    return item.status !== 'succeeded';
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
            Conversion History
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">
            Local browser session history of your conversion and compatibility analysis jobs.
            Stored locally on this device (not synced to an external account); server-side output
            files expire automatically after 30 minutes.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-2 text-xs font-semibold text-rose-200 hover:border-rose-400/60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Local History</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/converter')}
            className="onick-cta-button inline-flex min-h-[42px] items-center rounded-xl px-5 py-2 text-xs font-bold text-white"
          >
            New Conversion
          </button>
        </div>
      </div>

      {items.length > 0 && (
        <div className="mt-6 flex items-center gap-1 w-fit rounded-xl border border-white/10 bg-[#070A1B] p-1">
          {(
            [
              { id: 'all', label: `All (${items.length})` },
              {
                id: 'succeeded',
                label: `Succeeded (${items.filter((i) => i.status === 'succeeded').length})`
              },
              {
                id: 'incompatible',
                label: `Blocked / Reports (${items.filter((i) => i.status !== 'succeeded').length})`
              }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="onick-panel mt-8 flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center">
          <History className="h-10 w-10 text-cyan-300/70" />
          <h2 className="mt-4 font-display text-lg font-bold text-white">
            No conversion jobs in local session history yet
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
            Upload a .jar mod or test one of our sample mod archives in the Converter to see real
            job statuses, compatibility reports, and downloads appear here.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/converter')}
            className="onick-cta-button mt-5 inline-flex min-h-[44px] items-center rounded-xl px-6 py-2.5 text-sm font-bold text-white"
          >
            Go to Mod Converter
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {filtered.map((item) => (
            <div
              key={item.jobId}
              className="onick-panel flex flex-col justify-between gap-4 rounded-2xl p-5 md:flex-row md:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  {item.status === 'succeeded' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Succeeded</span>
                    </span>
                  ) : item.status === 'incompatible' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                      <ShieldAlert className="h-4 w-4" />
                      <span>Incompatible (Stopped Safely)</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                      <XCircle className="h-4 w-4" />
                      <span>Failed</span>
                    </span>
                  )}
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-xs text-slate-400 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>

                <div className="mt-1.5 truncate font-mono text-sm font-semibold text-white">
                  {item.originalFileName}
                </div>
                <div className="mt-1 text-xs text-slate-300">
                  <span className="font-mono text-cyan-200">
                    {item.sourceVersion} ({item.sourceLoader})
                  </span>{' '}
                  &rarr;{' '}
                  <span className="font-mono text-fuchsia-200">
                    {item.targetVersion} ({item.targetLoader})
                  </span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span className="text-slate-400">{item.summary}</span>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                {item.status === 'succeeded' && (
                  <a
                    href={`/api/jobs/${item.jobId}/download`}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download JAR</span>
                  </a>
                )}
                <a
                  href={`/api/jobs/${item.jobId}/report`}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Report</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
};
