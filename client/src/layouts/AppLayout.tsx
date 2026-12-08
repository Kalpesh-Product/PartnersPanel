import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { toast } from "sonner";
import { X } from "lucide-react";
import api from "../lib/axios";
import { logout } from "../redux/slices/authSlice";
import { ShellContext, type ShellProfile } from "../context/appShellContext";
import { trailFor } from "../lib/breadcrumbTrail";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";
import Footer from "../components/Footer";
import Breadcrumb from "../components/Breadcrumb";
import ScrollToTopButton from "../components/ScrollToTopButton";
import PageSkeleton from "../components/ui/Skeleton";
import NotificationPermissionBanner from "../components/NotificationPermissionBanner";
import { useRealtimeNotifications } from "../hooks/useRealtimeNotifications";
import PageGuideButton from "../tours/PageGuideButton";
import usePageTour from "../tours/usePageTour";

const BANNER_DISMISS_KEY = "wono:hide-notification-banner";

// One persistent shell for every authenticated module: header, rail, breadcrumb,
// content frame and footer mount once and only <Outlet /> swaps when the module
// changes. The partner profile is fetched here and shared through context, so
// moving between pages no longer refetches it or repaints the whole workspace.

const AppLayout = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { pathname, hash, key: locationKey } = useLocation();
  const [profile, setProfile] = useState<ShellProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isTourAvailable, startCurrentTour } = usePageTour(profile?.email);

  const loadProfile = async () => {
    const { data } = await api.get("/partners/me");
    const partner = data?.data as ShellProfile | undefined;
    if (!partner || !Array.isArray(partner.services)) throw new Error("Invalid partner profile");
    setProfile(partner);
  };

  useEffect(() => {
    let active = true;
    api
      .get("/partners/me")
      .then(({ data }) => {
        if (!active) return;
        const partner = data?.data as ShellProfile | undefined;
        if (!partner || !Array.isArray(partner.services)) throw new Error("Invalid partner profile");
        setProfile(partner);
      })
      .catch(() => {
        if (!active) return;
        dispatch(logout());
        navigate("/", { replace: true });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dispatch, navigate]);

  // Opening a module (including the sub-modules reached from the Customer
  // Support hub) always starts at the top of the page. The reset runs before
  // paint, again on the next frame, and once more shortly after so a lazy chunk
  // or skeleton swapping in cannot leave the page parked at the bottom.
  useLayoutEffect(() => {
    const reset = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    reset();
    const frame = window.requestAnimationFrame(reset);
    const timer = window.setTimeout(reset, 150);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [pathname, locationKey]);

  // Profile edits elsewhere (My Profile, Company Details) announce themselves so
  // the shell's header and every module see the same record.
  useEffect(() => {
    const handleProfileUpdated = (event: Event) => {
      const updated = (event as CustomEvent<Partial<ShellProfile>>).detail;
      if (updated) setProfile((current) => (current ? { ...current, ...updated } : (updated as ShellProfile)));
    };
    window.addEventListener("partner-profile-updated", handleProfileUpdated);
    return () => window.removeEventListener("partner-profile-updated", handleProfileUpdated);
  }, []);

  // Incomplete partner records still start on the setup form, same rule the
  // dashboard used to enforce on its own.
  useEffect(() => {
    if (!profile || pathname !== "/dashboard") return;
    const incomplete =
      profile.services.length === 0 ||
      profile.services.some(
        (service) =>
          !service.companyName || !service.countryOfOrigin || !service.state || !service.city || !service.address,
      );
    if (incomplete) navigate("/create-account", { replace: true });
  }, [profile, pathname, navigate]);

  const services = useMemo(() => profile?.services.map((entry) => entry.service) || [], [profile]);
  const companyLogo = profile?.services.find((entry) => entry.companyLogo?.url)?.companyLogo?.url;
  const activeItem = pathname.startsWith("/customer-support")
    ? "support"
    : pathname.startsWith("/profile")
      ? "profile"
      : undefined;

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

  // Real-time notifications over a single SSE connection (no polling). Plays a
  // chime + shows a desktop alert when a new unread notification arrives.
  const { requestPermission, enableAlerts, testAlert, permission } = useRealtimeNotifications({
    profile,
    setProfile,
  });

  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem(BANNER_DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [enablingAlerts, setEnablingAlerts] = useState(false);

  const dismissBanner = () => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(BANNER_DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleEnableAlerts = async () => {
    setEnablingAlerts(true);
    try {
      await enableAlerts();
    } finally {
      setEnablingAlerts(false);
    }
  };

  const showPermissionBanner =
    typeof Notification !== "undefined" && permission !== "granted" && !bannerDismissed;

  if (loading || !profile) {
    return <PageSkeleton breadcrumb={trailFor(pathname, hash).map((crumb) => crumb.label)} label="Loading workspace" />;
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F7F8FA] font-['Poppins']">
      <header className="sticky top-0 z-30 flex h-16 w-full shrink-0 items-center bg-white px-4 shadow-md">
        <Header
          userName={profile.fullName || "Partner"}
          userProfilePicture={profile.profilePicture?.url}
          companyLogo={companyLogo}
          onProfile={() => navigate("/profile/my-profile")}
          onSignOut={handleLogout}
          onOpenMobileSidebar={() => setSidebarOpen(true)}
          notifications={profile.notifications || []}
          onMarkRead={markNotificationRead}
          onMarkAllRead={markAllNotificationsRead}
          onRequestPermission={requestPermission}
          notificationPermission={permission}
          onTestAlert={testAlert}
        />
      </header>

      <div className="flex w-full flex-1">
        <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 overflow-y-auto bg-white md:block">
          <Sidebar
            services={services}
            activeItem={activeItem}
            onProfile={() => navigate("/profile/my-profile")}
            onSignOut={handleLogout}
          />
        </aside>

        {sidebarOpen ? (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="flex h-full w-64 flex-col overflow-y-auto">
              <Sidebar
                services={services}
                activeItem={activeItem}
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

        <main className="min-w-0 flex-1 bg-[#F7F8FA] p-3">
          <div data-tour="breadcrumb">
            <Breadcrumb items={trailFor(pathname, hash)} />
          </div>
          {showPermissionBanner ? (
            <div className="mt-2">
              <NotificationPermissionBanner
                permission={permission}
                busy={enablingAlerts}
                onEnable={() => void handleEnableAlerts()}
                onDismiss={dismissBanner}
              />
            </div>
          ) : null}
          <div data-tour="page-content" className="mt-2 rounded-xl border-2 border-slate-200 bg-white p-4 text-[12px] text-[#0F172A]">
            <ShellContext.Provider value={{ profile, services, setProfile, refreshProfile: loadProfile }}>
              <Outlet />
              <PageGuideButton available={isTourAvailable} onStart={startCurrentTour} />
            </ShellContext.Provider>
          </div>
        </main>
      </div>

      <Footer />
      <ScrollToTopButton />
    </div>
  );
};

export default AppLayout;
