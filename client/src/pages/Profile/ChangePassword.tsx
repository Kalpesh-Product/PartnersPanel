import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import { Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getErrorMessage } from "../../lib/getErrorMessage";
import { setCredentials } from "../../redux/slices/authSlice";
import type { RootState } from "../../redux/store";

type PasswordField = "currentPassword" | "newPassword" | "confirmPassword";

interface PasswordFormState {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const emptyForm: PasswordFormState = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

const validateNewPassword = (password: string): string => {
  if (password.length < 8) return "Must be at least 8 characters long.";
  if (password.length > 72) return "Password cannot exceed 72 characters.";
  if (!/(?=.*[a-z])(?=.*[A-Z])/.test(password)) {
    return "Include both uppercase and lowercase letters.";
  }
  if (!/(?=.*\d)(?=.*[^A-Za-z0-9])/.test(password)) {
    return "Include at least one number and one special character.";
  }
  return "";
};

// Same two-step flow as HostPanel: verify the current password, then set the
// new one. Both calls are re-checked against the partner record on the server.
const ChangePassword = () => {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const token = useSelector((state: RootState) => state.auth.token);
  const [form, setForm] = useState<PasswordFormState>(emptyForm);
  const [visible, setVisible] = useState<Record<PasswordField, boolean>>({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [verified, setVerified] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [changing, setChanging] = useState(false);

  const handleFieldChange = (field: PasswordField, value: string) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    if (field === "currentPassword") setVerified(false);
  };

  const toggleVisibility = (field: PasswordField) =>
    setVisible((previous) => ({ ...previous, [field]: !previous[field] }));

  const passwordAdornment = (field: PasswordField) => (
    <InputAdornment position="end">
      <IconButton
        edge="end"
        size="small"
        onClick={() => toggleVisibility(field)}
        onMouseDown={(event) => event.preventDefault()}
        aria-label={visible[field] ? "Hide password" : "Show password"}
      >
        {visible[field] ? <EyeOff size={17} /> : <Eye size={17} />}
      </IconButton>
    </InputAdornment>
  );

  const textFieldSx = (ready = false) => ({
    width: "100%",
    "& .MuiOutlinedInput-root": {
      borderRadius: "1rem",
      backgroundColor: ready ? "#f0fdf4" : "#f8fafc",
      fontFamily: "Poppins-Regular, sans-serif",
      fontSize: "0.875rem",
    },
    "& .MuiOutlinedInput-notchedOutline": { borderColor: ready ? "#bbf7d0" : "#e2e8f0" },
    "& .MuiInputLabel-root": { fontFamily: "Poppins-Regular, sans-serif", fontSize: "0.875rem" },
  });

  const handleVerify = async () => {
    if (!form.currentPassword) {
      toast.error("Please provide your current password.");
      return;
    }
    setVerifying(true);
    try {
      const { data } = await api.patch("/partners/me/verify-password", {
        currentPassword: form.currentPassword,
      });
      toast.success(data?.message || "Password verified.");
      setVerified(true);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to verify password. Please try again."));
      setVerified(false);
    } finally {
      setVerifying(false);
    }
  };

  const handleChangePassword = async () => {
    if (!verified) {
      toast.error("Please verify your current password first.");
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      toast.error("New password and confirm password do not match.");
      return;
    }
    const strengthError = validateNewPassword(form.newPassword);
    if (strengthError) {
      toast.error(`New password ${strengthError}`);
      return;
    }
    if (form.newPassword === form.currentPassword) {
      toast.error("Choose a new password that is different from your current password.");
      return;
    }

    setChanging(true);
    try {
      const { data } = await api.patch("/partners/me/change-password", {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
        confirmPassword: form.confirmPassword,
      });
      if (data?.accessToken && user && token) {
        dispatch(setCredentials({ user, token: data.accessToken as string }));
      }
      toast.success(data?.message || "Password changed successfully.");
      setForm(emptyForm);
      setVisible({ currentPassword: false, newPassword: false, confirmPassword: false });
      setVerified(false);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to change password. Please try again."));
    } finally {
      setChanging(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 font-pmedium">
      <div className="flex items-center justify-between pb-4">
        <span className="text-[15px] text-[#1E3D73] uppercase">Change Password</span>
      </div>

      <section className="rounded-[2rem] border border-white/80 bg-white/90 p-5 shadow-[0_18px_55px_rgba(15,23,42,0.08)] backdrop-blur sm:p-6">
      <input
        type="email"
        name="username"
        value={user?.email || ""}
        readOnly
        autoComplete="username"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute h-px w-px opacity-0"
      />

      <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
          <KeyRound size={20} />
        </div>
        <div>
          <h2 className="text-lg font-pmedium text-slate-900">Update Password</h2>
        </div>
      </div>

      <div className="mb-5 flex w-full flex-col items-stretch gap-3 md:flex-row md:items-center">
        <div className="w-full md:w-[49.3%]">
          <TextField
            size="small"
            label="Current Password"
            type={visible.currentPassword ? "text" : "password"}
            value={form.currentPassword}
            onChange={(event) => handleFieldChange("currentPassword", event.target.value)}
            disabled={verified || verifying}
            autoComplete="current-password"
            slotProps={{ input: { endAdornment: passwordAdornment("currentPassword") } }}
            sx={textFieldSx(verified)}
          />
        </div>
        {!verified ? <button
            type="button"
            onClick={handleVerify}
            disabled={verified || verifying || !form.currentPassword}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[12px] font-pmedium text-white transition-colors hover:bg-[#1E3D73] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {verifying ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
            Verify
          </button> : <span className="inline-flex h-10 items-center gap-1.5 rounded-2xl border border-green-200 bg-green-50 px-4 text-xs font-semibold text-green-700"><ShieldCheck size={14} />Verified</span>}
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField
          size="small"
          label="New Password"
          type={visible.newPassword ? "text" : "password"}
          value={form.newPassword}
          onChange={(event) => handleFieldChange("newPassword", event.target.value)}
          disabled={!verified}
          autoComplete="new-password"
          slotProps={{ input: { endAdornment: passwordAdornment("newPassword") } }}
          sx={textFieldSx()}
        />

        <TextField
          size="small"
          label="Confirm Password"
          type={visible.confirmPassword ? "text" : "password"}
          value={form.confirmPassword}
          onChange={(event) => handleFieldChange("confirmPassword", event.target.value)}
          disabled={!verified}
          autoComplete="new-password"
          slotProps={{ input: { endAdornment: passwordAdornment("confirmPassword") } }}
          sx={textFieldSx()}
        />
      </div>

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
        <div className="flex items-center gap-2"><ShieldCheck size={14} className="text-blue-600" /><span className="text-xs uppercase tracking-wider text-slate-600">Password Requirements</span></div>
        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">
          <li>Must be at least 8 characters long.</li>
          <li>Should include both uppercase and lowercase letters.</li>
          <li>Must contain at least one number or special character.</li>
        </ul>
      </div>

      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={handleChangePassword}
          disabled={!verified || changing || !form.newPassword || !form.confirmPassword}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-6 text-[13px] font-pmedium text-white transition-colors hover:bg-[#1E3D73] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {changing ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
          {changing ? "Updating…" : "Submit"}
        </button>
      </div>
      </section>
    </div>
  );
};

export default ChangePassword;
