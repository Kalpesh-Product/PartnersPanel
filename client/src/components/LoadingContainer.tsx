// Branded, text-free page loader. Built from Tailwind animations so it matches
// the HostPanel-style shell without depending on a caption appearing mid-load.
const LoadingContainer = ({ height = "40vh" }: { height?: string }) => {
  return (
    <div className={`flex w-full items-center justify-center ${height}`} role="status" aria-label="Loading">
      <div className="relative h-14 w-14" aria-hidden="true">
        <span className="absolute inset-0 rounded-full border-[3px] border-[#e8eefc]" />
        <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-r-[#2563EB] border-t-[#2d67f0]" />
        <span className="absolute inset-[10px] animate-pulse rounded-full bg-gradient-to-br from-[#2d67f0] to-[#1e3d73] shadow-[0_0_18px_rgba(45,103,240,0.35)]" />
        <span className="absolute -inset-2 animate-ping rounded-full border border-[#2d67f0]/20" />
      </div>
    </div>
  );
};

export default LoadingContainer;
