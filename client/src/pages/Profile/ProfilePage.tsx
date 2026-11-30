import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getErrorMessage } from "../../lib/getErrorMessage";
import { logout } from "../../redux/slices/authSlice";
import type { RootState } from "../../redux/store";
import Footer from "../../components/Footer";
import Header from "../../components/Header";
import LoadingContainer from "../../components/LoadingContainer";
import Sidebar from "../../components/Sidebar";
import { getActiveProfileTab, PROFILE_TABS } from "./profileTabs";
import type { PartnerProfile } from "./types";

// HostPanel keeps the profile area inside the same shell as the dashboard.
// This layout mirrors that shell (header, scrollable rail, breadcrumb, framed
// content, shared footer) and adds the three-tab profile navigation.
const ProfilePage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((state: RootState) => state.auth.user);
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get("/partners/me")
      .then(({ data }) => {
        if (!active) return;
        const partner = data?.data as PartnerProfile | undefined;
        if (!partner) throw new Error("Invalid partner profile");
        setProfile(partner);
      })
      .catch((error) => {
        if (!active) return;
        toast.error(getErrorMessage(error, "Failed to load your profile."));
        dispatch(logout());
        navigate("/", { replace: true });
      })
      .finally(() => {
        if (active) setCheckingProfile(false);
      });
    return () => {
      active = false;
    };
  }, [dispatch, navigate]);

  useEffect(() => {
    const handleProfileUpdated = (event: Event) => {
      const updated = (event as CustomEvent<PartnerProfile>).detail;
      if (updated) setProfile((current) => current ? { ...current, ...updated } : updated);
    };
    window.addEventListener("partner-profile-updated", handleProfileUpdated);
    return () => window.removeEventListener("partner-profile-updated", handleProfileUpdated);
  }, []);

  const handleLogout = async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      dispatch(logout());
      navigate("/", { replace: true });
    }
  };

  const markNotificationRead = async (notificationId: string) => {
    try {
      await api.patch(`/partners/me/notifications/${notificationId}/read`);
      setProfile((current) =>
        current
          ? {
              ...current,
              notifications: (current.notifications || []).map((item) =>
                String(item._id) === notificationId ? { ...item, readAt: new Date().toISOString() } : item,
              ),
            }
          : current,
      );
    } catch {
      toast.error("Could not mark that notification as read.");
    }
  };

  const markAllNotificationsRead = async () => {
    try {
      await api.patch("/partners/me/notifications/read-all");
      const now = new Date().toISOString();
      setProfile((current) =>
        current
          ? {
              ...current,
              notifications: (current.notifications || []).map((item) => ({ ...item, readAt: item.readAt || now })),
            }
          : current,
      );
    } catch {
      toast.error("Could not update your notifications.");
    }
  };

  if (checkingProfile) return <LoadingContainer height="min-h-screen" />;
  if (!profile) return null;

  const ownerName = profile.fullName || user?.fullName || "Partner";
  const services = profile.services.map((entry) => entry.service);
  const activeTab = getActiveProfileTab(location.pathname);
  const pageLabel = activeTab?.label || "Profile";
  const companyLogo = profile.services.find((service) => service.companyLogo?.url)?.companyLogo?.url;

  return (
    <div className="flex h-screen w-full flex-col justify-between overflow-y-auto bg-[#F7F8FA]">
      <header className="flex h-16 w-full shrink-0 items-center bg-white px-4 shadow-md">
        <Header
          userName={ownerName}
          userProfilePicture={profile.profilePicture?.url}
          companyLogo={companyLogo}
          onProfile={() => navigate("/profile/my-profile")}
          onSignOut={handleLogout}
          onOpenMobileSidebar={() => setSidebarOpen(true)}
          notifications={profile.notifications || []}
          onMarkRead={markNotificationRead}
          onMarkAllRead={markAllNotificationsRead}
        />
      </header>

      <div className="flex h-[calc(100vh-4rem)] w-full shrink-0">
        <aside className="hidden h-full bg-white md:block">
          <Sidebar
            services={services}
            onProfile={() => navigate("/profile/my-profile")}
            onSignOut={handleLogout}
          />
        </aside>

        {sidebarOpen ? (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="flex h-full w-64 flex-col overflow-y-auto">
              <Sidebar
                services={services}
                onProfile={() => navigate("/profile/my-profile")}
                onSignOut={handleLogout}
                onCloseDrawer={() => setSidebarOpen(false)}
              />
            </div>
            <button
              type="button"
              aria-label="Close sidebar"
              onClick={() => setSidebarOpen(false)}
              className="flex-1 bg-[#0f172a]/45 backdrop-blur-[2px]"
            >
              <span className="sr-only">Close</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
              className="absolute left-[16rem] top-3 rounded-md bg-white/90 p-1.5 text-gray-700"
            >
              <X size={16} />
            </button>
          </div>
        ) : null}

        <div className="h-full w-full min-w-0 flex-1 overflow-y-auto">
          <main className="flex w-full flex-col gap-2 bg-[#F7F8FA] p-3">
            <div className="flex items-center gap-2 rounded-[0.75rem] bg-white p-4 font-pmedium text-sm font-semibold">
              <NavLink to="/profile/my-profile" className="text-slate-600 hover:text-[#2563EB]">
                Profile
              </NavLink>
              {activeTab ? (
                <>
                  <ChevronRight size={14} className="text-slate-400" />
                  <span className="text-slate-900">{pageLabel}</span>
                </>
              ) : null}
            </div>

            <div id="scrollable-content" className="flex min-w-0 flex-col justify-between rounded-[0.75rem] bg-white">
              <div className="w-full min-w-0 rounded-xl border-default border-slate-200 p-4" data-tour="page-content">
                {activeTab ? (
                  <div className="mb-4 flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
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
            </div>
          </main>
        </div>
      </div>

      <Footer />

      <button
        type="button"
        aria-label="Chat with partner support"
        className="fixed bottom-6 right-6 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#1E3D73]"
      >
        <span className="text-lg font-pbold">?</span>
      </button>
    </div>
  );
};

export default ProfilePage;
