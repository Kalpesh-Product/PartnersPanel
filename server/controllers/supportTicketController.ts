import type { NextFunction, Response } from "express";
import crypto from "crypto";
import Partner from "../models/Partner.js";
import PartnerSupportTicket, { PARTNER_TICKET_STATUSES } from "../models/PartnerSupportTicket.js";
import { deleteFileFromS3, uploadFileToS3 } from "../config/s3config.js";
import type { AuthedRequest } from "../middlewares/verifyJwt.js";

const clean = (value: unknown, max = 500) => String(value || "").trim().slice(0, max);
const ticketCode = () => `PST-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

const uploadAttachments = async (files: Express.Multer.File[], partnerId: string) =>
  Promise.all(
    files.map(async (file) => {
      const key = `partners/${partnerId}/support/${Date.now()}-${crypto.randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
      const uploaded = await uploadFileToS3(key, file);
      return { ...uploaded, name: clean(file.originalname, 200) || "attachment", mimeType: file.mimetype };
    }),
  );

export const listMySupportTickets = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const data = await PartnerSupportTicket.find({ partner: req.partnerId }).sort({ createdAt: -1 }).lean();
    res.json({ data });
  } catch (error) { next(error); }
};

export const createMySupportTicket = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const partner = await Partner.findById(req.partnerId).select("fullName email services").lean();
    if (!partner) return res.status(404).json({ message: "Partner account not found." });
    const title = clean(req.body?.title, 120);
    const description = clean(req.body?.description, 2000);
    if (!title || !description) return res.status(400).json({ message: "Title and description are required." });
    const service = clean(req.body?.service, 100);
    const serviceEntry = partner.services.find((entry: any) => entry.service === service) || partner.services[0];
    const files = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];
    const attachments = await uploadAttachments(files, String(partner._id));
    const data = await PartnerSupportTicket.create({
      ticketId: ticketCode(), partner: partner._id, partnerName: partner.fullName, partnerEmail: partner.email,
      companyName: serviceEntry?.companyName || "", service, title, description,
      pageUrl: clean(req.body?.pageUrl, 500), attachments,
    });
    res.status(201).json({ message: "Support ticket raised successfully.", data });
  } catch (error) { next(error); }
};

export const createMySupportFollowUp = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const parent = await PartnerSupportTicket.findOne({ _id: req.params.id, partner: req.partnerId });
    if (!parent) return res.status(404).json({ message: "Support ticket not found." });
    if (parent.status !== "Resolved") return res.status(400).json({ message: "Follow-ups can only be raised for resolved tickets." });
    const description = clean(req.body?.description, 2000);
    if (!description) return res.status(400).json({ message: "Follow-up description is required." });
    const files = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];
    const attachments = await uploadAttachments(files, String(req.partnerId));
    const data = await PartnerSupportTicket.create({
      ticketId: ticketCode(), partner: req.partnerId, parentTicket: parent._id,
      partnerName: parent.partnerName, partnerEmail: parent.partnerEmail,
      companyName: parent.companyName, service: parent.service,
      title: clean(req.body?.title, 120) || `Follow-up: ${parent.title}`,
      description, pageUrl: clean(req.body?.pageUrl, 500) || parent.pageUrl, attachments,
    });
    res.status(201).json({ message: "Follow-up ticket raised successfully.", data });
  } catch (error) { next(error); }
};

export const closeMySupportTicket = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const ticket = await PartnerSupportTicket.findOne({ _id: req.params.id, partner: req.partnerId });
    if (!ticket) return res.status(404).json({ message: "Support ticket not found." });
    if (ticket.status !== "Resolved") return res.status(400).json({ message: "Only resolved tickets can be closed." });
    ticket.status = "Closed";
    ticket.closedByPartnerAt = new Date();
    await ticket.save();
    res.json({ message: "Support ticket closed.", data: ticket });
  } catch (error) { next(error); }
};

export const updateMySupportTicket = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const ticket = await PartnerSupportTicket.findOne({ _id: req.params.id, partner: req.partnerId });
    if (!ticket) return res.status(404).json({ message: "Support ticket not found." });
    if (ticket.status !== "Open") return res.status(400).json({ message: "Only raised tickets can be edited." });
    const title = clean(req.body?.title, 120);
    const description = clean(req.body?.description, 2000);
    if (!title || !description) return res.status(400).json({ message: "Title and description are required." });
    const files = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];
    const additions = await uploadAttachments(files, String(req.partnerId));
    ticket.title = title;
    ticket.description = description;
    ticket.pageUrl = clean(req.body?.pageUrl, 500);
    ticket.service = clean(req.body?.service, 100);
    ticket.attachments = [...ticket.attachments, ...additions].slice(0, 5);
    await ticket.save();
    res.json({ message: "Support ticket updated.", data: ticket });
  } catch (error) { next(error); }
};

export const deleteMySupportTicket = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const ticket = await PartnerSupportTicket.findOne({ _id: req.params.id, partner: req.partnerId });
    if (!ticket) return res.status(404).json({ message: "Support ticket not found." });
    if (ticket.status !== "Open") return res.status(400).json({ message: "Only raised tickets can be deleted." });
    await Promise.all(ticket.attachments.map((file: any) => deleteFileFromS3(String(file.id || "")).catch(() => undefined)));
    await ticket.deleteOne();
    res.json({ message: "Support ticket deleted." });
  } catch (error) { next(error); }
};

export const listSupportTicketsAdmin = async (req: any, res: Response, next: NextFunction) => {
  try {
    const filter: Record<string, unknown> = {};
    if (req.query.status && req.query.status !== "All") filter.status = req.query.status;
    const data = await PartnerSupportTicket.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ data });
  } catch (error) { next(error); }
};

export const updateSupportTicketAdmin = async (req: any, res: Response, next: NextFunction) => {
  try {
    const status = clean(req.body?.status, 30);
    if (!PARTNER_TICKET_STATUSES.includes(status as any)) return res.status(400).json({ message: "Invalid ticket status." });
    const resolutionMessage = clean(req.body?.resolutionMessage, 2000);
    if (status === "Resolved" && !resolutionMessage) return res.status(400).json({ message: "Resolution message is required." });
    const updates: Record<string, unknown> = { status };
    if (resolutionMessage) updates.resolutionMessage = resolutionMessage;
    if (status === "Resolved" || status === "Closed") {
      updates.resolvedAt = new Date();
      updates.resolvedByName = clean(req.body?.resolvedByName, 120);
      updates.resolvedByEmail = clean(req.body?.resolvedByEmail, 160).toLowerCase();
    }
    const data = await PartnerSupportTicket.findByIdAndUpdate(req.params.id, { $set: updates }, { returnDocument: "after" });
    if (!data) return res.status(404).json({ message: "Support ticket not found." });
    res.json({ message: "Support ticket updated.", data });
  } catch (error) { next(error); }
};
