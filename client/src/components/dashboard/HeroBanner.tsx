import type { ReactNode } from "react";

// Shared dashboard hero banner (image + gradient tint + title) so every
// dashboard landing page — Customer Support, each Value Added Service —
// shares one look instead of each page styling its own banner.
const HeroBanner = ({
  image,
  titlePrimary,
  titleAccent,
  description,
  meta,
  tags,
}: {
  image: string;
  titlePrimary: string;
  titleAccent: string;
  description: string;
  meta?: ReactNode;
  tags: string[];
}) => (
  <div className="relative mb-2 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-[0_12px_30px_rgba(37,99,235,0.1)]">
    <div className="relative h-44 w-full sm:h-[12rem]">
      <img
        src={image}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-center"
        style={{
          WebkitMaskImage: "linear-gradient(to right, transparent 0%, transparent 32%, black 62%, black 100%)",
          maskImage: "linear-gradient(to right, transparent 0%, transparent 32%, black 62%, black 100%)",
        }}
      />
      <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#2563EB]/45 via-[#3b82f6]/25 to-[#60a5fa]/15">
        <div className="absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/15 blur-3xl" />
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-full bg-white/90 sm:w-[66%]"
        style={{
          WebkitMaskImage: "linear-gradient(to right, black 0%, black 76%, transparent 100%)",
          maskImage: "linear-gradient(to right, black 0%, black 76%, transparent 100%)",
        }}
      />
      <div className="absolute inset-y-0 left-0 flex w-full flex-col justify-center gap-2.5 px-6 py-6 sm:w-[70%]">
        <h1 data-page-title className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[22px] font-pbold uppercase leading-[0.95] tracking-tight sm:text-[28px]">
          <span className="text-primary">{titlePrimary}</span>
          <span className="text-accent">{titleAccent}</span>
        </h1>
        <p className="max-w-sm text-[11px] font-pmedium leading-5 text-slate-500">{description}</p>
        {meta}
        <div className="mt-1 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-[0.06em] text-blue-600">{tag}</span>
          ))}
        </div>
      </div>
    </div>
  </div>
);

export default HeroBanner;
