import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import Footer from "../Footer";

// HostPanel-style skeletons: grey animated placeholders that match the shape of
// the page being loaded, instead of a spinner. `PageSkeleton` also stands in for
// the app chrome (header, rail, breadcrumb) while a lazy route chunk downloads.

export const Skeleton = ({ className = "" }: { className?: string }) => (
  <div aria-hidden="true" className={`skeleton-shimmer rounded-md ${className}`} />
);

export function RouteContentSkeleton() {
  return (
    <div aria-hidden="true" className="animate-pulse space-y-4">
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-xl bg-slate-200/80" />
        <div className="space-y-2">
          <div className="h-4 w-44 rounded-md bg-slate-200/80" />
          <div className="h-3 w-64 max-w-full rounded-md bg-slate-100" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-24 rounded-2xl border border-slate-100 bg-slate-100/70" />
        ))}
      </div>
      <div className="h-[420px] rounded-2xl border border-slate-100 bg-slate-100/50" />
    </div>
  );
}

export function PageSkeleton({
  breadcrumb = ["Dashboard"],
  label = "Loading page",
  children,
}: {
  breadcrumb?: string[];
  label?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className="flex min-h-screen w-full flex-col bg-[#F7F8FA] font-['Poppins']"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <header className="sticky top-0 z-30 flex h-16 w-full shrink-0 items-center justify-between gap-4 bg-white px-4 shadow-md">
        <div className="flex animate-pulse items-center gap-3">
          <div className="h-10 w-36 rounded-lg bg-slate-200/80" />
          <div className="hidden h-9 w-9 rounded-lg bg-slate-100 sm:block" />
        </div>
        <div className="flex animate-pulse items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-slate-100" />
          <div className="h-10 w-32 rounded-[14px] bg-slate-100" />
        </div>
      </header>

      <div className="flex w-full flex-1">
        <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] w-64 shrink-0 flex-col gap-2 overflow-y-auto border-r border-black/10 bg-[#efefef] p-4 md:flex">
          <div className="mb-3 h-5 w-24 animate-pulse rounded-full bg-white" />
          <div className="mb-2 h-9 w-full animate-pulse rounded-md bg-white/80" />
          {Array.from({ length: 9 }).map((_, index) => (
            <div key={index} className="h-8 w-full animate-pulse rounded-md bg-white/60" />
          ))}
        </aside>

        <main className="min-w-0 flex-1 bg-[#F7F8FA] p-3">
          <div className="flex flex-wrap items-center gap-2 rounded-[0.75rem] bg-white p-4 font-pmedium text-sm font-semibold">
            {breadcrumb.map((crumb, index) => (
              <span key={`${crumb}-${index}`} className="flex items-center gap-2">
                {index > 0 ? <ChevronRight size={14} className="text-slate-400" aria-hidden="true" /> : null}
                <span className={index === breadcrumb.length - 1 ? "text-slate-900" : "text-slate-500"}>
                  {crumb}
                </span>
              </span>
            ))}
          </div>
          <div className="mt-2 rounded-xl border-2 border-slate-200 bg-white p-4">
            {children ?? <RouteContentSkeleton />}
          </div>
        </main>
      </div>

      <Footer />
    </div>
  );
}

export function CustomerSupportSkeleton() {
  return (
    <div aria-hidden="true" className="flex animate-pulse flex-col gap-4">
      <div className="mb-3 flex flex-col items-start justify-between gap-3 md:flex-row md:items-end">
        <div className="w-full space-y-2">
          <div className="h-5 w-40 rounded-md bg-slate-200/80" />
          <div className="h-3 w-full max-w-md rounded-md bg-slate-100" />
        </div>
        <div className="h-7 w-32 self-start rounded-full bg-slate-100 md:self-auto" />
      </div>

      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
          >
            <div className="space-y-2">
              <div className="h-2.5 w-20 rounded-md bg-slate-200/80" />
              <div className="h-4 w-10 rounded-md bg-slate-200/80" />
              <div className="h-2 w-24 rounded-md bg-slate-100" />
            </div>
            <div className="h-8 w-8 shrink-0 rounded-2xl bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-100 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100/60 bg-slate-50/50 p-3 sm:flex-row sm:items-center sm:p-4">
          <div className="h-9 min-w-[180px] flex-1 rounded-lg bg-slate-200/80" />
          <div className="flex flex-wrap items-center gap-2">
            {["w-12", "w-16", "w-20", "w-20"].map((width, index) => (
              <div key={index} className={`h-9 ${width} rounded-lg bg-slate-200/70`} />
            ))}
            <div className="h-9 w-28 rounded-lg bg-slate-200/80" />
          </div>
        </div>

        <div className="grid grid-cols-6 gap-4 border-b border-slate-100/60 bg-slate-50/40 px-5 py-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-3 rounded-md bg-slate-200/80" />
          ))}
        </div>

        <div className="divide-y divide-slate-100/60">
          {Array.from({ length: 6 }).map((_, rowIndex) => (
            <div key={rowIndex} className="grid grid-cols-6 items-center gap-4 px-5 py-4">
              <div className="h-4 rounded-md bg-slate-100" />
              <div className="col-span-2 space-y-1.5">
                <div className="h-3.5 rounded-md bg-slate-200/70" />
                <div className="h-2.5 w-3/4 rounded-md bg-slate-100" />
              </div>
              <div className="h-4 rounded-md bg-slate-100" />
              <div className="h-5 w-16 rounded-full bg-slate-200/70" />
              <div className="mx-auto h-7 w-7 rounded-lg bg-slate-200/70" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CustomerSupportDashboardSkeleton() {
  return (
    <div aria-hidden="true" className="flex animate-pulse flex-col gap-4">
      <div className="h-40 w-full rounded-xl bg-slate-100 sm:h-48" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="min-h-[112px] rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="h-2.5 w-20 rounded-md bg-slate-200/80" />
                <div className="h-5 w-10 rounded-md bg-slate-200/80" />
              </div>
              <div className="h-9 w-9 rounded-lg bg-slate-100" />
            </div>
            <div className="mt-3 h-2 w-28 rounded-md bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4">
        {Array.from({ length: 2 }).map((_, index) => (
          <div key={index} className="h-24 rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <div className="mb-3 h-8 w-8 rounded-lg bg-slate-100" />
            <div className="h-3.5 w-32 rounded-md bg-slate-200/80" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {Array.from({ length: 2 }).map((_, index) => (
          <div key={index} className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <div className="h-3 w-40 rounded-md bg-slate-200/80" />
              <div className="mt-2 h-2.5 w-56 max-w-full rounded-md bg-slate-100" />
            </div>
            <div className="h-[300px] bg-slate-50/50" />
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="h-3 w-44 rounded-md bg-slate-200/80" />
        </div>
        <div className="space-y-3 p-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-8 rounded-lg bg-slate-100/80" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default PageSkeleton;
