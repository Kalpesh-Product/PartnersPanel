import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import SupportDialog from "./SupportDialog";

type Options = { title: string; message: string; confirmLabel?: string; tone?: "primary" | "danger" };
const ConfirmContext = createContext<(options: Options) => Promise<boolean>>(() => Promise.resolve(false));
// eslint-disable-next-line react-refresh/only-export-components
export const useAppConfirm = () => useContext(ConfirmContext);

export const AppConfirmProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<(Options & { resolve: (value: boolean) => void }) | null>(null);
  const confirm = useCallback((options: Options) => new Promise<boolean>((resolve) => setState({ ...options, resolve })), []);
  const finish = (value: boolean) => { state?.resolve(value); setState(null); };
  return <ConfirmContext.Provider value={confirm}>
    {children}
    <SupportDialog open={Boolean(state)} title={state?.title || ""} onClose={() => finish(false)}
      footer={<><button type="button" onClick={() => finish(false)} className="rounded-xl bg-slate-100 px-5 py-2.5 text-xs font-pmedium text-slate-700">Cancel</button><button type="button" onClick={() => finish(true)} className={`rounded-xl px-5 py-2.5 text-xs font-pmedium text-white ${state?.tone === "danger" ? "bg-rose-600 hover:bg-rose-700" : "bg-[#2563EB] hover:bg-blue-700"}`}>{state?.confirmLabel || "Confirm"}</button></>}>
      <p className="text-sm font-pmedium leading-6 text-slate-600">{state?.message}</p>
    </SupportDialog>
  </ConfirmContext.Provider>;
};
