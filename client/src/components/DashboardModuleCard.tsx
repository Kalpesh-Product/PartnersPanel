import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";

type DashboardModuleCardProps = {
  icon: ReactNode;
  title: string;
  route: string;
  description: string;
  color?: string;
  meta?: string;
};

const DashboardModuleCard = ({ icon, title, route, description, color = "#2563EB", meta }: DashboardModuleCardProps) => {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(route)} className="group relative flex min-h-[154px] min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-5 text-center shadow-[0_2px_8px_rgba(15,23,42,0.06)] transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_10px_24px_rgba(37,99,235,0.12)]">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 opacity-80" style={{ backgroundColor: color }} />
      <ArrowRight size={14} className="absolute bottom-3 right-3 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-blue-600" />
      <span className="mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${color}12`, color }}>{icon}</span>
      <span className="max-w-full text-[13px] font-pmedium leading-[1.35] text-slate-900 [overflow-wrap:anywhere]">{title}</span>
      <span className="mt-1.5 line-clamp-2 max-w-[190px] text-[9px] font-pmedium leading-4 text-slate-400">{description}</span>
      {meta ? <span className="mt-3 rounded-full px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-[0.06em]" style={{ backgroundColor: `${color}10`, color }}>{meta}</span> : null}
    </button>
  );
};

export default DashboardModuleCard;
