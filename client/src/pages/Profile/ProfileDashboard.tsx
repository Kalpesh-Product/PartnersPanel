import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { ArrowRight, Building2, CheckCircle2, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getErrorMessage } from "../../lib/getErrorMessage";
import { PARTNER_PLAN_LABELS } from "../../lib/partnerPlans";
import LoadingContainer from "../../components/LoadingContainer";
import { PROFILE_TABS } from "./profileTabs";
import type { PartnerProfile } from "./types";

const REQUIRED_COMPANY_FIELDS = ["companyName", "countryOfOrigin", "state", "city", "address"] as const;

const ProfileDashboard = () => {
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get("/partners/me")
      .then(({ data }) => {
        if (active) setProfile((data?.data as PartnerProfile) || null);
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Failed to load your profile."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <LoadingContainer height="min-h-[360px]" />;
  if (!profile) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-[13px] font-pmedium text-slate-500">
        Your profile could not be loaded. Refresh the page to try again.
      </div>
    );
  }

  const services = profile.services || [];
  const totalFields = services.length * REQUIRED_COMPANY_FIELDS.length;
  const filledFields = services.reduce(
    (count, service) =>
      count + REQUIRED_COMPANY_FIELDS.filter((field) => Boolean(String(service[field] || "").trim())).length,
    0,
  );
  const companyCompleteness = totalFields > 0 ? Math.round((filledFields / totalFields) * 100) : 0;
  const hasContact = Boolean(profile.contactNumber || profile.email);
  const planLabel = profile.plan ? PARTNER_PLAN_LABELS[profile.plan] : "Free";

  const cards = [
    {
      id: PROFILE_TABS[0].id,
      route: PROFILE_TABS[0].route,
      icon: Building2,
      title: "Company Details",
      description: "Business details, service offerings and markets for each approved service.",
      meta: `${services.length} service${services.length === 1 ? "" : "s"} on file`,
      progress: companyCompleteness,
      accent: "#2563EB",
    },
    {
      id: PROFILE_TABS[1].id,
      route: PROFILE_TABS[1].route,
      icon: UserRound,
      title: "My Profile",
      description: "Your name, sign-in email, contact number, country and LinkedIn profile.",
      meta: hasContact ? "Contact details on file" : "Add your contact details",
      progress: hasContact ? 100 : 50,
      accent: "#059669",
    },
    {
      id: PROFILE_TABS[2].id,
      route: PROFILE_TABS[2].route,
      icon: KeyRound,
      title: "Change Password",
      description: "Verify your current password before setting a new strong password.",
      meta: "Password security",
      progress: 100,
      accent: "#7C3AED",
    },
  ];

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <section className="relative overflow-hidden rounded-[1.75rem] border border-blue-100 bg-gradient-to-br from-blue-50/80 via-white to-white p-5 shadow-[0_12px_34px_rgba(37,99,235,0.08)] sm:p-6">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-blue-100/70" />
        <div className="pointer-events-none absolute -bottom-24 right-40 h-56 w-56 rounded-full bg-blue-50/70" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] ring-1 ring-blue-100 sm:flex">
              <UserRound size={21} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-pmedium uppercase tracking-[0.22em] text-[#2563EB]">Partner profile</p>
              <h1 className="mt-2 text-xl font-pmedium text-[#1E3D73] sm:text-2xl">
                Hello, {profile.fullName || "Partner"} 👋
              </h1>
              <p className="mt-1 text-xs font-pmedium text-slate-500 sm:text-sm">
                Manage your company and account details from one place.
              </p>
            </div>
          </div>
          <span className="w-fit rounded-full border border-blue-100 bg-white px-3 py-1.5 text-[10px] font-pmedium uppercase tracking-widest text-[#2563EB] shadow-sm">
            {planLabel} Plan
          </span>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <ShieldCheck size={16} className="text-[#2563EB]" />
          <h2 className="text-sm font-pmedium uppercase tracking-widest text-slate-700">Profile modules</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <NavLink
                key={card.id}
                to={card.route}
                className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_12px_30px_rgba(37,99,235,0.1)]"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${card.accent}12`, color: card.accent }}
                  >
                    <Icon size={19} />
                  </div>
                  <ArrowRight size={16} className="mt-1 text-slate-300 transition-colors group-hover:text-[#2563EB]" />
                </div>
                <h3 className="text-[15px] font-pmedium text-slate-900">{card.title}</h3>
                <p className="mt-1 flex-1 text-[12px] font-pmedium leading-relaxed text-slate-500">{card.description}</p>
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-pmedium uppercase tracking-widest text-slate-400">
                    <span>{card.meta}</span>
                    <span style={{ color: card.accent }}>{card.progress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: `${card.progress}%`, backgroundColor: card.accent }} />
                  </div>
                </div>
              </NavLink>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[10px] font-pmedium uppercase tracking-[0.2em] text-slate-400">Account status</p>
          <div className="mt-3 flex items-center gap-2 text-[13px] font-pmedium text-slate-700">
            <CheckCircle2 size={16} className="text-emerald-600" />
            Sign-in and profile access are active
          </div>
          <p className="mt-2 text-[12px] font-pmedium leading-relaxed text-slate-500">
            {profile.email || "Your sign-in email"} · {services.length} approved service{services.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[10px] font-pmedium uppercase tracking-[0.2em] text-slate-400">Need to update something?</p>
          <p className="mt-3 text-[13px] font-pmedium leading-relaxed text-slate-700">
            Company details are saved per service. Contact and password changes apply to your whole partner account.
          </p>
          <NavLink to={PROFILE_TABS[0].route} className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-pmedium text-[#2563EB] hover:underline">
            Open Company Details <ArrowRight size={14} />
          </NavLink>
        </div>
      </section>
    </div>
  );
};

export default ProfileDashboard;
