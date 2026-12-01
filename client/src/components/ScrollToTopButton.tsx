import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

// Universal scroll-to-top control rendered once by the app shell. Light blue,
// and only visible once the page has been scrolled down from the top.
const ScrollToTopButton = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 240);
    const frame = window.requestAnimationFrame(onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Scroll to top"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`fixed bottom-6 right-6 z-[65] flex h-12 w-12 items-center justify-center rounded-full bg-primary-blue text-white shadow-lg transition-all duration-300 hover:bg-primary-blue focus:outline-none focus:ring-2 focus:ring-blue-300 focus:ring-offset-2 ${
        visible ? "pointer-events-auto translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      }`}
    >
      <ArrowUp size={18} strokeWidth={2.4} />
    </button>
  );
};

export default ScrollToTopButton;
