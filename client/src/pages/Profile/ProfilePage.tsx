import { NavLink, Outlet, useLocation } from "react-router-dom";
import { getActiveProfileTab, PROFILE_TABS } from "./profileTabs";

// The app shell owns the header, rail, breadcrumb, frame and footer. This module
// only renders the three-tab profile navigation and the active tab's content.
const ProfilePage = () => {
  const location = useLocation();
  const activeTab = getActiveProfileTab(location.pathname);

  return (
    <div className="flex flex-col gap-4">
      {activeTab ? (
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
          {PROFILE_TABS.map((tab) => {
            const isActive = activeTab.id === tab.id;
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.id}
                to={tab.route}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-[10px] font-pmedium uppercase tracking-widest transition-all ${
                  isActive
                    ? "bg-[#2563EB] text-white shadow-sm"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </NavLink>
            );
          })}
        </div>
      ) : null}

      <div className={activeTab ? "" : "py-1"}>
        <Outlet />
      </div>
    </div>
  );
};

export default ProfilePage;
