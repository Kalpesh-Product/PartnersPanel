import type { LucideIcon } from "lucide-react";

export type MetricCard = {
  label: string;
  value: number | string;
  note: string;
  icon: LucideIcon;
  tone: string;
  accent?: string;
  labelTone?: string;
};

// Shared compact metric-card row so every module's overview tiles share one
// size and spacing instead of each page inventing its own card.
const MetricCardGrid = ({ cards }: { cards: MetricCard[] }) => (
  <div data-tour="metric-cards" className="grid grid-cols-2 gap-3 md:grid-cols-4">
    {cards.map(({ label, value, note, icon: Icon, tone, accent, labelTone }) => (
      <div
        key={label}
        className={`flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm transition-all hover:shadow-md ${accent || ""}`}
      >
        <div className="min-w-0">
          <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${labelTone || "text-slate-400"}`}>{label}</p>
          <p className="text-[18px] font-pmedium leading-none text-slate-900">{value}</p>
          <p className="mt-1.5 truncate text-[9px] font-pmedium text-slate-400">{note}</p>
        </div>
        <div className={`shrink-0 rounded-2xl p-2 ${tone}`}><Icon size={16} /></div>
      </div>
    ))}
  </div>
);

export default MetricCardGrid;
