import React, { useState } from 'react';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import type { AppRoute } from '../components/Navbar.tsx';

interface AboutFaqPageProps {
  onNavigate: (route: AppRoute) => void;
}

const FAQS = [
  {
    question: 'Can ONICK convert a compiled 1.20.1 Forge mod like Vics Point Blank to 1.21.4?',
    answer:
      'No—and any tool claiming to do that automatically with a single click is misleading you. Mods like Vics Point Blank contain hundreds of compiled Java class files, Mixins, and rendering hooks built against Minecraft 1.20.1 (Java 17) and Forge internals. Minecraft 1.21.4 requires Java 21, uses Data Components instead of ItemStack NBT, and changed rendering/entity APIs. ONICK inspects your JAR safely and gives you an honest Compatibility Report explaining those blockers rather than producing a broken file.'
  },
  {
    question: 'Which Minecraft mods CAN be genuinely converted automatically?',
    answer:
      'Two categories can be safely migrated today: (1) Data and resource-driven mod JARs with 0 compiled .class files and 0 Mixins—our engine regenerates Fabric, Forge (lowcodefml), or NeoForge metadata, updates pack.mcmeta pack_format, and renames 1.21 plural datapack folders (recipes -> recipe, tags/items -> tags/item, etc.). (2) Same-loader compiled mods with zero Mixins moving within a compatible patch window (such as 1.21 -> 1.21.1 or 1.20.2 -> 1.20.4).'
  },
  {
    question: 'Do you ever execute uploaded .jar files on your servers?',
    answer:
      'Never. Uploaded .jar archives are treated strictly as untrusted ZIP archives. We validate ZIP headers, prevent path traversal, inspect descriptors (fabric.mod.json, mods.toml, neoforge.mods.toml) and class major version bytes statically in memory/isolated temp storage, and delete files automatically after retention expiry.'
  },
  {
    question: 'Why does the app validate the rebuilt JAR before letting me download it?',
    answer:
      'After running any transformation, our post-build validator re-opens the generated .jar archive, verifies ZIP CRC32 checksums, and parses the updated JSON/TOML descriptor and pack.mcmeta to ensure the output file is structurally valid.'
  },
  {
    question: 'What is needed to extend ONICK for automated Java bytecode or source migration?',
    answer:
      'Automated migration of compiled Java mods across major Minecraft versions requires integrating an external Java compiler/Gradle toolchain (JDK 17/21, Fabric Loom / NeoGradle / ForgeGradle), official Mojang & Intermediary mapping tables, and AST-based source refactoring (such as OpenRewrite or Remapper pipelines) running in isolated container sandboxes.'
  }
];

export const AboutFaqPage: React.FC<AboutFaqPageProps> = ({ onNavigate }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="border-b border-white/10 pb-6">
        <h1 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
          About ONICK MOD CONVERTER &amp; FAQ
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
          Transparent engineering behind our Minecraft mod inspection and conversion platform.
        </p>
      </div>

      {/* Security & Architecture Summary */}
      <section className="mt-8 onick-panel rounded-2xl p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-cyan-300" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Security, Isolation &amp; Honest Engineering
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              ONICK MOD CONVERTER pairs a responsive web interface with a modular Node.js/Express
              backend worker. Every uploaded archive is confined to an isolated temporary workspace,
              checked against size and entry-count limits, and automatically purged after the
              configured retention period (default 30 minutes).
            </p>
          </div>
        </div>
      </section>

      {/* Accordion FAQ */}
      <section className="mt-10">
        <h2 className="font-display text-xl font-bold text-white">
          Frequently Asked Questions
        </h2>
        <div className="mt-4 space-y-3">
          {FAQS.map((faq, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={idx} className="onick-panel rounded-2xl overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-white hover:bg-white/[0.02]"
                >
                  <span>{faq.question}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-cyan-300 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-white/10 px-5 py-4 text-sm leading-relaxed text-slate-300">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="mt-10 flex justify-center">
        <button
          type="button"
          onClick={() => onNavigate('/converter')}
          className="onick-cta-button inline-flex min-h-[46px] items-center rounded-xl px-7 py-3 font-display text-sm font-bold text-white"
        >
          Open Mod Converter
        </button>
      </div>
    </main>
  );
};
