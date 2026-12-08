import { Router } from "express";
import {
  getMe,
  getDashboardAnalytics,
  getMyServiceAccessRequests,
  requestPlanUpgrade,
  requestServiceAccess,
  requestServiceAccessBulk,
  updateMyProfile,
  getSetupAgreement,
  uploadSetupDocument,
  markNotificationRead,
  markAllNotificationsRead,
  streamNotifications,
  updateMyAccountDetails,
  updateMyBankDetails,
  verifyPartnerPassword,
  changePartnerPassword,
  uploadPartnerProfileImage,
  removePartnerProfileImage,
  getMyTourProgress,
  saveMyTourProgress,
} from "../controllers/partnerController.js";
import verifyJwt from "../middlewares/verifyJwt.js";
import upload from "../middlewares/uploadSetupDocument.js";
import uploadPartnerImage from "../middlewares/uploadPartnerImage.js";
import uploadSupportAttachments from "../middlewares/uploadSupportAttachments.js";
import { closeMySupportTicket, createMySupportFollowUp, createMySupportTicket, deleteMySupportTicket, listMySupportTickets, updateMySupportTicket } from "../controllers/supportTicketController.js";
import { cancelMyCase, completeMyCase, decideMyCase, decideMyCaseNegotiation, getMyCase, listMyCases, listMyReviews, postMyCaseProgress, requestMyCaseDocuments, reviewMyCaseDocument, startMyVisaApplications, submitMyCaseQuote, updateMyVisaApplication } from "../controllers/partnerCaseController.js";
import { createPartnerPlanCheckout, getMyPlanBilling, getPartnerPlanSettings, listMyPlanPayments } from "../controllers/partnerPlanController.js";
import { listMyCommissions } from "../controllers/commissionController.js";

const router = Router();

router.use(verifyJwt);
router.get("/me", getMe);
router.get("/plans", getPartnerPlanSettings);
router.get("/me/dashboard-analytics", getDashboardAnalytics);
router.get("/me/tour-progress", getMyTourProgress);
router.patch("/me/tour-progress/:tourKey", saveMyTourProgress);
router.get("/me/commissions", listMyCommissions);
router.patch("/me/account", updateMyAccountDetails);
router.patch("/me/bank-details", updateMyBankDetails);
router.patch("/me/verify-password", verifyPartnerPassword);
router.patch("/me/change-password", changePartnerPassword);
router.patch("/me/profile-image", uploadPartnerImage.single("file"), uploadPartnerProfileImage);
router.delete("/me/profile-image", removePartnerProfileImage);
router.put("/me/profile", updateMyProfile);
router.post("/me/plan-request", requestPlanUpgrade);
router.post("/me/plan-checkout", createPartnerPlanCheckout);
router.get("/me/plan-billing", getMyPlanBilling);
router.get("/me/plan-payments", listMyPlanPayments);
router.get("/me/service-access-requests", getMyServiceAccessRequests);
router.post("/me/service-access-requests", requestServiceAccess);
router.post("/me/service-access-requests/bulk", requestServiceAccessBulk);
router.get("/me/agreement", getSetupAgreement);
router.post("/me/setup-documents", upload.single("file"), uploadSetupDocument);
router.get("/me/notifications/stream", streamNotifications);
router.patch("/me/notifications/read-all", markAllNotificationsRead);
router.patch("/me/notifications/:id/read", markNotificationRead);
router.get("/me/support-tickets", listMySupportTickets);
router.post("/me/support-tickets", uploadSupportAttachments.array("attachments", 5), createMySupportTicket);
router.post("/me/support-tickets/:id/follow-up", uploadSupportAttachments.array("attachments", 5), createMySupportFollowUp);
router.patch("/me/support-tickets/:id", uploadSupportAttachments.array("attachments", 5), updateMySupportTicket);
router.delete("/me/support-tickets/:id", deleteMySupportTicket);
router.patch("/me/support-tickets/:id/close", closeMySupportTicket);
router.get("/me/cases", listMyCases);
router.get("/me/reviews", listMyReviews);
router.get("/me/cases/:caseRef", getMyCase);
router.post("/me/cases/:caseRef/decision", decideMyCase);
router.post("/me/cases/:caseRef/cancel", cancelMyCase);
router.post("/me/cases/:caseRef/applications/start", startMyVisaApplications);
router.patch("/me/visa-applications/:applicationRef", updateMyVisaApplication);
router.post("/me/cases/:caseRef/progress", postMyCaseProgress);
router.post("/me/cases/:caseRef/complete", completeMyCase);
router.post("/me/cases/:caseRef/quotes", submitMyCaseQuote);
router.post("/me/cases/:caseRef/negotiation-decision", decideMyCaseNegotiation);
router.post("/me/cases/:caseRef/document-requests", requestMyCaseDocuments);
router.patch("/me/cases/:caseRef/document-requests/:requestId", reviewMyCaseDocument);

export default router;
