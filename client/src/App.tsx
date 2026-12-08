import { lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ForgotPasswordVerifyPage from "./pages/ForgotPasswordVerifyPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./layouts/AppLayout";
import { AppConfirmProvider } from "./components/support/AppConfirmProvider";

// Authenticated screens are split into their own chunks; ProtectedRoute wraps
// them in Suspense with the app-shell skeleton while the chunk downloads.
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const CreateAccountPage = lazy(() => import("./pages/CreateAccountPage"));
const ProfilePage = lazy(() => import("./pages/Profile/ProfilePage"));
const CompanyDetails = lazy(() => import("./pages/Profile/CompanyDetails"));
const MyProfile = lazy(() => import("./pages/Profile/MyProfile"));
const ChangePassword = lazy(() => import("./pages/Profile/ChangePassword"));
const BankDetails = lazy(() => import("./pages/Profile/BankDetails"));
const CustomerSupportPage = lazy(() => import("./pages/CustomerSupportPage"));
const CustomerSupportDashboard = lazy(() => import("./pages/CustomerSupportDashboard"));
const ServiceDashboardPage = lazy(() => import("./pages/ServiceDashboardPage"));
const LeadsPage = lazy(() => import("./pages/LeadsPage"));
const VisaSupportLeadsPage = lazy(() => import("./pages/VisaSupportLeadsPage"));
const VisaSupportCasePage = lazy(() => import("./pages/VisaSupportCasePage"));
const VisaApplicationsPage = lazy(() => import("./pages/VisaApplicationsPage"));
const VisaApplicationWorkspacePage = lazy(() => import("./pages/VisaApplicationWorkspacePage"));
const VisaCommissionWalletPage = lazy(() => import("./pages/VisaCommissionWalletPage"));
const VisaAnalyticsPage = lazy(() => import("./pages/VisaAnalyticsPage"));
const PlanBillingPage = lazy(() => import("./pages/PlanBillingPage"));
const ReviewsRatingsPage = lazy(() => import("./pages/ReviewsRatingsPage"));
const ReviewsRatingsDashboard = lazy(() => import("./pages/ReviewsRatingsDashboard"));

function App() {
  return (
    <>
      {/* Same toast placement HostPanel uses: success/error messages stack in
          the bottom-right corner. */}
      <Toaster richColors position="bottom-right" />
      <AppConfirmProvider><Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/register/:token" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/forgot-password/verify" element={<ForgotPasswordVerifyPage />} />
        <Route path="/forgot-password/reset" element={<ResetPasswordPage />} />
        <Route element={<ProtectedRoute />}>
          {/* Onboarding keeps its own full-screen layout, outside the workspace shell. */}
          <Route path="/create-account" element={<CreateAccountPage />} />
          {/* Every module below renders inside the shared shell, so switching
              modules only swaps the content pane. */}
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/customer-support" element={<CustomerSupportDashboard />} />
            <Route path="/customer-support/raised" element={<CustomerSupportPage modulePage="raised" />} />
            <Route path="/customer-support/resolved" element={<CustomerSupportPage modulePage="resolved" />} />
            <Route path="/services/:service" element={<ServiceDashboardPage />} />
            <Route path="/services/visaPartner/leads" element={<VisaSupportLeadsPage />} />
            <Route path="/services/:service/leads" element={<LeadsPage />} />
            <Route path="/services/visaPartner/applications" element={<VisaApplicationsPage />} />
            <Route path="/services/visaPartner/applications/:caseRef" element={<VisaApplicationWorkspacePage />} />
            <Route path="/services/visaPartner/commission-wallet" element={<VisaCommissionWalletPage />} />
            <Route path="/services/visaPartner/analytics" element={<VisaAnalyticsPage />} />
            <Route path="/services/:service/leads/:caseRef" element={<VisaSupportCasePage />} />
            <Route path="/plan-billing" element={<PlanBillingPage />} />
            <Route path="/reviews-ratings" element={<ReviewsRatingsDashboard />} />
            <Route path="/reviews-ratings/all" element={<ReviewsRatingsPage />} />
            <Route path="/profile" element={<ProfilePage />}>
              <Route index element={<Navigate to="my-profile" replace />} />
              <Route path="company-details" element={<CompanyDetails />} />
              <Route path="my-profile" element={<MyProfile />} />
              <Route path="change-password" element={<ChangePassword />} />
              <Route path="bank-details" element={<BankDetails />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes></AppConfirmProvider>
    </>
  );
}

export default App;
