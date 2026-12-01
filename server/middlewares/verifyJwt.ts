import jwt from "jsonwebtoken";
import type { Request } from "express";
import Partner from "../models/Partner.js";

export interface AuthedRequest extends Request {
  partnerId?: string;
  partnerEmail?: string;
}

const disabledMessage = "This account has been disabled. Please contact the WONO team to restore access.";

const verifyJwt = (req: any, res: any, next: any) => {
  const header = req.headers?.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Access token is required." });

  jwt.verify(token, process.env.JWT_SECRET as string, async (err: unknown, decoded: any) => {
    if (err) return res.status(403).json({ message: "Invalid or expired access token." });

    try {
      // A deactivated partner must lose access immediately, even while an
      // already-issued JWT is still inside its short expiry window.
      const partner = await Partner.findById(decoded.partnerId).select("isActive");
      if (!partner) return res.status(401).json({ message: "Partner not found." });
      if (!partner.isActive) return res.status(403).json({ message: disabledMessage });

      req.partnerId = decoded.partnerId;
      req.partnerEmail = decoded.email;
      return next();
    } catch (error) {
      return next(error);
    }
  });
};

export default verifyJwt;
