// Branded skeleton loader for screens without a page-specific skeleton. HostPanel
// uses grey skeletons rather than a spinner, so this keeps that language but adds
// motion: an equalizer inside the brand tile, shimmering text bars and a thin
// sweeping progress track.
const LoadingContainer = ({ height = "40vh" }: { height?: string }) => {
  return (
    <div className={`flex w-full items-center justify-center ${height}`} role="status" aria-label="Loading">
      <div className="w-full max-w-sm px-6">
        <div className="flex flex-col items-center gap-6">
          <div className="relative flex h-16 w-16 items-center justify-center">
            <span aria-hidden="true" className="absolute -inset-2 rounded-[1.6rem] border border-[#2563EB]/15" />
            <span aria-hidden="true" className="absolute -inset-2 animate-ping rounded-[1.6rem] border border-[#2563EB]/25" />
            <span className="relative flex h-16 w-16 items-center justify-center rounded-[1.35rem] bg-gradient-to-br from-[#2563EB] to-[#1E3D73] shadow-[0_18px_40px_-14px_rgba(37,99,235,0.65)]">
              <span className="flex items-end gap-1" aria-hidden="true">
                {[10, 16, 22].map((barHeight, index) => (
                  <span
                    key={barHeight}
                    className="w-1 origin-bottom animate-[loader-bar_1.1s_ease-in-out_infinite] rounded-full bg-white/90"
                    style={{ height: `${barHeight}px`, animationDelay: `${index * 0.14}s` }}
                  />
                ))}
              </span>
            </span>
          </div>

          <div className="w-full space-y-2.5">
            <div className="skeleton-shimmer mx-auto h-3 w-40 rounded-full" />
            <div className="skeleton-shimmer mx-auto h-2.5 w-64 max-w-full rounded-full" />
            <div className="skeleton-shimmer mx-auto h-2.5 w-44 rounded-full" />
          </div>

          <div className="relative h-1 w-44 overflow-hidden rounded-full bg-slate-200/70">
            <span className="absolute inset-y-0 w-1/3 animate-[loader-sweep_1.5s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-transparent via-[#2563EB] to-transparent" />
          </div>
        </div>
        <span className="sr-only">Loading</span>
      </div>
    </div>
  );
};

export default LoadingContainer;
