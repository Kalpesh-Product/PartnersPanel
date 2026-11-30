import { createPortal } from "react-dom";
import { X } from "lucide-react";

interface ProfileImagePreviewProps {
  open: boolean;
  src: string;
  alt: string;
  onClose: () => void;
}

const ProfileImagePreview = ({ open, src, alt, onClose }: ProfileImagePreviewProps) => {
  if (!open || !src) return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="relative max-h-[86vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <img src={src} alt={alt} className="max-h-[80vh] max-w-full rounded-xl object-contain" />
        <button type="button" onClick={onClose} aria-label="Close image preview" className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950">
          <X size={18} />
        </button>
      </div>
    </div>,
    document.body,
  );
};

export default ProfileImagePreview;
