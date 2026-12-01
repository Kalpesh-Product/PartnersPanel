import { X } from "lucide-react";
import type { ReactNode } from "react";

const SupportDialog = ({ open, title, subtitle, children, footer, onClose }: {
  open: boolean; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; onClose: () => void;
}) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0F172A]/40 p-3 backdrop-blur-sm" onMouseDown={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-blue-50/30 p-5 sm:p-6">
          <div><h2 className="text-base font-pmedium tracking-tight text-slate-800 lg:text-lg">{title}</h2>{subtitle ? <p className="mt-1 text-[11px] font-pmedium text-slate-500">{subtitle}</p> : null}</div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 shadow-sm hover:text-slate-700"><X size={16} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-slate-100 p-4">{footer}</div> : null}
      </div>
    </div>
  );
};

export default SupportDialog;
