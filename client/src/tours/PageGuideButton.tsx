import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp } from "lucide-react";
import { useLocation } from "react-router-dom";

const findPageHeading = () => {
  const candidates = Array.from(document.querySelectorAll<HTMLElement>(
    '[data-tour="page-content"] [data-page-title], [data-tour="page-content"] h1, [data-tour="page-content"] h2',
  ));
  return candidates.find((candidate) => {
    const rect = candidate.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && !candidate.closest('[role="dialog"]');
  }) || null;
};

const PageGuideButton = ({ available, onStart }: { available: boolean; onStart: () => void }) => {
  const { pathname } = useLocation();
  const [portalHost, setPortalHost] = useState<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!available) return;
    let host: HTMLSpanElement | null = null;
    let frameId = 0;
    const attach = () => {
      if (host?.isConnected) return;
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => {
        const heading = findPageHeading();
        if (!heading || host?.isConnected) return;
        host = document.createElement("span");
        host.dataset.pageGuideAnchor = "true";
        host.className = "ml-2 inline-flex self-center normal-case";
        heading.appendChild(host);
        setPortalHost(host);
      });
    };
    attach();
    const pageContent = document.querySelector('[data-tour="page-content"]');
    const observer = new MutationObserver(attach);
    if (pageContent) observer.observe(pageContent, { childList: true, subtree: true });
    return () => {
      window.cancelAnimationFrame(frameId);
      observer.disconnect();
      host?.remove();
    };
  }, [available, pathname]);

  if (!available || !portalHost) return null;
  return createPortal(
    <button type="button" data-tour="page-guide-button" onClick={onStart} aria-label="Show this page guide" title="Show this page guide" className="group relative inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-pmedium leading-none text-[#2563EB] shadow-sm transition-all hover:border-blue-300 hover:bg-[#2563EB] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2">
      <CircleHelp aria-hidden="true" size={14} strokeWidth={2} /><span>Guide</span>
    </button>,
    portalHost,
  );
};

export default PageGuideButton;
