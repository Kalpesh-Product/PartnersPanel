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
  updateMyAccountDetails,
  verifyPartnerPassword,
  changePartnerPassword,
  uploadPartnerProfileImage,
  removePartnerProfileImage,
} from "../controllers/partnerController.js";
import verifyJwt from "../middlewares/verifyJwt.js";
import upload from "../middlewares/uploadSetupDocument.js";
import uploadPartnerImage from "../middlewares/uploadPartnerImage.js";
import uploadSupportAttachments from "../middlewares/uploadSupportAttachments.js";
import { closeMySupportTicket, createMySupportFollowUp, createMySupportTicket, deleteMySupportTicket, listMySupportTickets, updateMySupportTicket } from "../controllers/supportTicketController.js";

const router = Router();

router.use(verifyJwt);
router.get("/me", getMe);
router.get("/me/dashboard-analytics", getDashboardAnalytics);
router.patch("/me/account", updateMyAccountDetails);
router.patch("/me/verify-password", verifyPartnerPassword);
router.patch("/me/change-password", changePartnerPassword);
router.patch("/me/profile-image", uploadPartnerImage.single("file"), uploadPartnerProfileImage);
router.delete("/me/profile-image", removePartnerProfileImage);
router.put("/me/profile", updateMyProfile);
router.post("/me/plan-request", requestPlanUpgrade);
router.get("/me/service-access-requests", getMyServiceAccessRequests);
router.post("/me/service-access-requests", requestServiceAccess);
router.post("/me/service-access-requests/bulk", requestServiceAccessBulk);
router.get("/me/agreement", getSetupAgreement);
router.post("/me/setup-documents", upload.single("file"), uploadSetupDocument);
router.patch("/me/notifications/read-all", markAllNotificationsRead);
router.patch("/me/notifications/:id/read", markNotificationRead);
router.get("/me/support-tickets", listMySupportTickets);
router.post("/me/support-tickets", uploadSupportAttachments.array("attachments", 5), createMySupportTicket);
router.post("/me/support-tickets/:id/follow-up", uploadSupportAttachments.array("attachments", 5), createMySupportFollowUp);
router.patch("/me/support-tickets/:id", uploadSupportAttachments.array("attachments", 5), updateMySupportTicket);
router.delete("/me/support-tickets/:id", deleteMySupportTicket);
router.patch("/me/support-tickets/:id/close", closeMySupportTicket);

export default router;
