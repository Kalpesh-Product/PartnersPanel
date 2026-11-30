import { createContext, useContext, type Dispatch, type SetStateAction } from "react";

// Mirrors HostPanel's context/SideBarContext.tsx: the header toggle and the
// sidebar rail share one piece of state, so collapsing the rail also widens
// the dashboard column in lockstep.
export interface SidebarContextValue {
  isSidebarOpen: boolean;
  setIsSidebarOpen: Dispatch<SetStateAction<boolean>>;
}

export const SidebarContext = createContext<SidebarContextValue>({
  isSidebarOpen: true,
  setIsSidebarOpen: () => {},
});

export const useSidebar = () => useContext(SidebarContext);
