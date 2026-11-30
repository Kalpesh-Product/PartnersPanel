import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Camera, Eye, LockKeyhole, Loader2, Pencil, Save, Trash2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getContinentForCountry } from "../../lib/countryContinent";
import { getErrorMessage } from "../../lib/getErrorMessage";
import { PARTNER_PLAN_LABELS } from "../../lib/partnerPlans";
import { fieldClassName } from "../../lib/serviceDetailsForm";
import { setCredentials } from "../../redux/slices/authSlice";
import type { RootState } from "../../redux/store";
import { showSuccessAlert } from "../../utils/alerts";
import CountrySingleSelect from "../../components/CountrySingleSelect";
import LoadingContainer from "../../components/LoadingContainer";
import { FieldLabel } from "../../components/PartnerServiceDetailsForm";
import ProfileImagePreview from "../../components/ProfileImagePreview";
import type { PartnerProfile } from "./types";

interface ProfileFormState {
  fullName: string;
  contact: string;
  currentCountry: string;
  linkedinProfile: string;
}

const toForm = (profile: PartnerProfile): ProfileFormState => ({
  fullName: profile.fullName || "",
  contact: [profile.contactCode, profile.contactNumber].filter(Boolean).join(" "),
  currentCountry: profile.currentCountry || "",
  linkedinProfile: profile.linkedinProfile || "",
});

const splitContact = (value: string) => {
  const normalized = value.trim();
  const match = normalized.match(/^(\+\d{1,4})\s*(.*)$/);
  return {
    contactCode: match?.[1] || "",
    contactNumber: (match?.[2] || normalized).replace(/[\s()-]/g, ""),
  };
};

const MyProfile = () => {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const token = useSelector((state: RootState) => state.auth.token);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [form, setForm] = useState<ProfileFormState>({ fullName: "", contact: "", currentCountry: "", linkedinProfile: "" });
  const [isEditing, setIsEditing] = useState(false);
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [removingImage, setRemovingImage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.get("/partners/me")
      .then(({ data }) => {
        if (!active) return;
        const partner = (data?.data as PartnerProfile) || null;
        if (!partner) return;
        setProfile(partner);
        setForm(toForm(partner));
      })
      .catch((error) => active && toast.error(getErrorMessage(error, "Failed to load your profile.")))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  if (loading) return <LoadingContainer height="min-h-[360px]" />;
  if (!profile) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-[13px] font-pmedium text-slate-500">Your profile could not be loaded. Refresh the page to try again.</div>;

  const updateField = (field: keyof ProfileFormState, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  const initials = (profile.fullName || "P").split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  const profileImage = profile.profilePicture?.url || "";
  const continent = getContinentForCountry(form.currentCountry);
  const planLabel = profile.plan ? PARTNER_PLAN_LABELS[profile.plan] : "Free";

  const cancelEditing = () => {
    setForm(toForm(profile));
    setIsEditing(false);
  };

  const handleImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Profile image must be 2 MB or smaller.");
      return;
    }
    setUploadingImage(true);
    try {
      const imageData = new FormData();
      imageData.append("kind", "profilePicture");
      imageData.append("file", file);
      const { data } = await api.patch("/partners/me/profile-image", imageData);
      const updated = { ...profile, profilePicture: data?.data || profile.profilePicture };
      setProfile(updated);
      window.dispatchEvent(new CustomEvent("partner-profile-updated", { detail: updated }));
      toast.success("Profile picture updated.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update profile picture."));
    } finally {
      setUploadingImage(false);
      event.target.value = "";
    }
  };

  const removeImage = async () => {
    if (!profileImage || !window.confirm("Remove your profile picture?")) return;
    setRemovingImage(true);
    try {
      const { data } = await api.delete("/partners/me/profile-image", { data: { kind: "profilePicture" } });
      const updated = (data?.data as PartnerProfile) || { ...profile, profilePicture: null };
      setProfile(updated);
      setImagePreviewOpen(false);
      window.dispatchEvent(new CustomEvent("partner-profile-updated", { detail: updated }));
      toast.success("Profile picture removed.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to remove profile picture."));
    } finally {
      setRemovingImage(false);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.fullName.trim()) return toast.error("Full name is required.");
    const { contactCode, contactNumber } = splitContact(form.contact);
    if (contactNumber && !/^\d{6,15}$/.test(contactNumber)) return toast.error("Enter a valid contact number with 6 to 15 digits.");

    setSaving(true);
    try {
      const { data } = await api.patch("/partners/me/account", {
        fullName: form.fullName.trim(),
        contactCode,
        contactNumber,
        currentCountry: form.currentCountry,
        linkedinProfile: form.linkedinProfile.trim(),
      });
      const updated = { ...profile, ...(data?.data as PartnerProfile) };
      setProfile(updated);
      window.dispatchEvent(new CustomEvent("partner-profile-updated", { detail: updated }));
      setForm(toForm(updated));
      setIsEditing(false);
      if (user && token) dispatch(setCredentials({ user: { ...user, fullName: updated.fullName }, token }));
      await showSuccessAlert("Your profile has been updated.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update your profile."));
    } finally {
      setSaving(false);
    }
  };

  const controlClass = `${fieldClassName()} disabled:cursor-default disabled:border-slate-200 disabled:bg-white disabled:text-slate-700 disabled:opacity-100`;

  return (
    <form onSubmit={handleSave} className="font-pmedium" noValidate>
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-5 flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => profileImage && setImagePreviewOpen(true)} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full bg-blue-50 ring-1 ring-blue-100" aria-label={profileImage ? "View profile picture" : "Profile picture placeholder"}>
              {profileImage ? <img src={profileImage} alt="Profile" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-xl text-[#2563EB]">{initials || "P"}</span>}
            </button>
            <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImage} className="hidden" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-[#2563EB]">Partner account</p>
              <h2 className="text-lg text-slate-900">{profile.fullName || "Partner"}</h2>
              <p className="mt-1 text-[12px] text-slate-500">{profile.email}</p>
              <span className="mt-2 inline-flex rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#2563EB]">{planLabel} Plan</span>
              {(profileImage || isEditing) ? <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                {profileImage ? <button type="button" onClick={() => setImagePreviewOpen(true)} className="inline-flex items-center gap-1 text-slate-600 hover:text-[#2563EB]"><Eye size={13} />View</button> : null}
                {isEditing ? <><button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploadingImage} className="inline-flex items-center gap-1 text-[#2563EB] disabled:opacity-60">{uploadingImage ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}{profileImage ? "Change" : "Add photo"}</button>{profileImage ? <button type="button" onClick={removeImage} disabled={removingImage} className="inline-flex items-center gap-1 text-rose-600 disabled:opacity-60">{removingImage ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}Remove</button> : null}</> : null}
              </div> : null}
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            {isEditing ? <><button type="button" onClick={cancelEditing} disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[12px] text-slate-600 hover:bg-slate-50"><X size={15} />Cancel</button><button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[12px] text-white hover:bg-[#1E3D73] disabled:opacity-60">{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}{saving ? "Saving..." : "Save"}</button></> : <button type="button" onClick={() => setIsEditing(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[12px] text-white hover:bg-[#1E3D73]"><Pencil size={15} />Edit</button>}
          </div>
        </div>

        <div className="mb-4 flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]"><UserRound size={20} /></div><div><h3 className="text-[15px] text-slate-900">Personal Information</h3><p className="mt-0.5 text-[12px] text-slate-500">Manage the person responsible for this partner account.</p></div></div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          <div className="flex flex-col"><FieldLabel required>Full Name</FieldLabel><input value={form.fullName} disabled={!isEditing} onChange={(event) => updateField("fullName", event.target.value)} className={controlClass} /></div>
          <div className="flex flex-col"><FieldLabel>Email Address</FieldLabel><div className="relative"><input value={profile.email} disabled className={`${controlClass} pr-10`} /><LockKeyhole className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8d99ad]" size={15} /></div></div>
          <div className="flex flex-col"><FieldLabel>Contact Number</FieldLabel><input value={form.contact} disabled={!isEditing} onChange={(event) => updateField("contact", event.target.value)} className={controlClass} placeholder="+91 98765 43210" /></div>
          <div className="flex flex-col"><FieldLabel>Country</FieldLabel><CountrySingleSelect value={form.currentCountry} disabled={!isEditing} onChange={(next) => updateField("currentCountry", next)} /></div>
          <div className="flex flex-col"><FieldLabel>Continent</FieldLabel><input value={continent || "--"} disabled className={controlClass} /></div>
          <div className="flex flex-col"><FieldLabel>LinkedIn</FieldLabel><input type="url" value={form.linkedinProfile} disabled={!isEditing} onChange={(event) => updateField("linkedinProfile", event.target.value)} className={controlClass} placeholder="linkedin.com/in/..." /></div>
        </div>
      </section>
      <ProfileImagePreview open={imagePreviewOpen} src={profileImage} alt="Profile picture" onClose={() => setImagePreviewOpen(false)} />
    </form>
  );
};

export default MyProfile;
