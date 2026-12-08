import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

// Shared module page header: icon badge + title + subtitle in a bordered
// white card, with an optional right-side slot for a status chip or action.
// Used by every module landing page so the top of the page looks the same
// everywhere (Visa Support Leads, Customer Support, etc).
const ModuleHeader = ({
  icon: Icon,
  title,
  subtitle,
  actions,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) => (
  <header data-tour="module-header" className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 data-page-title className="flex items-center gap-2 text-[20px] font-pmedium uppercase tracking-tight text-primary">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-accent">
            <Icon size={16} />
          </span>
          {title}
        </h1>
        <p className="mt-1 text-[11px] font-pmedium text-slate-500">{subtitle}</p>
      </div>
      {actions}
    </div>
  </header>
);

export default ModuleHeader;
