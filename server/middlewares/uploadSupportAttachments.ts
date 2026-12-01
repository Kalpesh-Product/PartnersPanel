import multer from "multer";

const allowedTypes = ["image/png", "image/jpeg", "image/webp", "application/pdf", "text/csv"];

const uploadSupportAttachments = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => {
    if (allowedTypes.includes(file.mimetype)) return callback(null, true);
    callback(new Error("Only PNG, JPG, WEBP, PDF or CSV attachments are allowed."));
  },
});

export default uploadSupportAttachments;
