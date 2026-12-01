import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { BreadcrumbItem } from "../lib/breadcrumbTrail";

// Same shell the profile area already uses: a white rounded strip with the
// section trail as links and the current page as plain bold text. Every crumb
// except the last is clickable so the trail doubles as navigation.

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

const Breadcrumb = ({ items, className = "" }: BreadcrumbProps) => (
  <nav
    aria-label="Breadcrumb"
    className={`flex flex-wrap items-center gap-2 rounded-[0.75rem] bg-white p-4 font-pmedium text-sm font-semibold ${className}`}
  >
    {items.map((item, index) => {
      const isLast = index === items.length - 1;
      return (
        <span key={`${item.label}-${index}`} className="flex items-center gap-2">
          {index > 0 ? (
            <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
          ) : null}
          {isLast || !item.to ? (
            <span aria-current={isLast ? "page" : undefined} className="text-slate-900">
              {item.label}
            </span>
          ) : (
            <Link
              to={item.to}
              className="rounded px-0.5 text-slate-600 transition-colors hover:text-[#2563EB]"
            >
              {item.label}
            </Link>
          )}
        </span>
      );
    })}
  </nav>
);

export default Breadcrumb;
