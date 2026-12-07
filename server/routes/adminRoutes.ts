import { Router } from "express";
import verifyAdminApiKey from "../middlewares/verifyAdminApiKey.js";
import {
  checkPartnerEmailAdmin,
  listPartnerLeadStatuses,
  listPartnersAdmin,
  updatePartnerAdmin,
} from "../controllers/adminPartnerController.js";
import { listServiceAccessRequests, reviewServiceAccessRequest } from "../controllers/adminServiceAccessController.js";
import { listFollowUps, createFollowUp, updateFollowUp } from "../controllers/followUpController.js";
import { listCommissions, createCommission, updateCommission } from "../controllers/commissionController.js";
import { listSupportTicketsAdmin, updateSupportTicketAdmin } from "../controllers/supportTicketController.js";
import {
  createNomadsCase,
  getCaseAdmin,
  getNomadsCase,
  listNomadsCases,
  listCasesAdmin,
  listEligiblePartners,
  selectPartnerForNomadsCase,
  decideNomadsCaseQuote,
  uploadNomadsCaseDocument,
  submitNomadsCaseDocument,
  removeNomadsCaseDocumentDraft,
  startNomadsVisaApplications,
  updateNomadsVisaApplicationIntake,
  submitNomadsVisaApplicationIntake,
  createNomadsCasePaymentLink,
  confirmNomadsCasePayment,
  submitNomadsCaseReview,
  listReviewsAdmin,
} from "../controllers/partnerCaseController.js";
import {
  confirmPartnerPlanPaymentAdmin,
  endPartnerPlanSubscriptionAdmin,
  getPartnerPlanPaymentsAdmin,
  getPartnerPlanSettings,
  updatePartnerPlanSettingsAdmin,
} from "../controllers/partnerPlanController.js";

const router = Router();

router.use(verifyAdminApiKey);

router.get("/check-email", checkPartnerEmailAdmin);
router.get("/partners", listPartnersAdmin);
router.get("/lead-statuses", listPartnerLeadStatuses);
router.get("/plan-settings", getPartnerPlanSettings);
router.patch("/plan-settings", updatePartnerPlanSettingsAdmin);
router.get("/plan-payments", getPartnerPlanPaymentsAdmin);
router.post("/plan-payments/confirm", confirmPartnerPlanPaymentAdmin);
router.post("/plan-payments/subscription-ended", endPartnerPlanSubscriptionAdmin);
router.patch("/partners/:id", updatePartnerAdmin);
router.get("/service-access-requests", listServiceAccessRequests);
router.patch("/service-access-requests/:id", reviewServiceAccessRequest);

router.get("/follow-ups", listFollowUps);
router.post("/follow-ups", createFollowUp);
router.patch("/follow-ups/:id", updateFollowUp);

router.get("/commissions", listCommissions);
router.post("/commissions", createCommission);
router.patch("/commissions/:id", updateCommission);
router.get("/support-tickets", listSupportTicketsAdmin);
router.patch("/support-tickets/:id", updateSupportTicketAdmin);
router.post("/cases/integrations/nomads", createNomadsCase);
router.get("/cases/integrations/nomads", listNomadsCases);
router.get("/cases/integrations/nomads/:caseRef", getNomadsCase);
router.get("/cases/integrations/nomads/:caseRef/eligible-partners", listEligiblePartners);
router.post("/cases/integrations/nomads/:caseRef/select-partner", selectPartnerForNomadsCase);
router.post("/cases/integrations/nomads/:caseRef/quote-decision", decideNomadsCaseQuote);
router.post("/cases/integrations/nomads/:caseRef/document-requests/:requestId/upload", uploadNomadsCaseDocument);
router.delete("/cases/integrations/nomads/:caseRef/document-requests/:requestId/upload", removeNomadsCaseDocumentDraft);
router.post("/cases/integrations/nomads/:caseRef/document-requests/:requestId/submit", submitNomadsCaseDocument);
router.post("/cases/integrations/nomads/:caseRef/applications/start", startNomadsVisaApplications);
router.patch("/cases/integrations/nomads/:caseRef/applications/:applicationRef", updateNomadsVisaApplicationIntake);
router.post("/cases/integrations/nomads/:caseRef/applications/:applicationRef/submit", submitNomadsVisaApplicationIntake);
router.post("/cases/integrations/nomads/:caseRef/payment-link", createNomadsCasePaymentLink);
router.post("/cases/integrations/nomads/:caseRef/payment-confirmed", confirmNomadsCasePayment);
router.post("/cases/integrations/nomads/:caseRef/review", submitNomadsCaseReview);
router.get("/reviews", listReviewsAdmin);
router.get("/cases", listCasesAdmin);
router.get("/cases/:caseRef", getCaseAdmin);

export default router;
