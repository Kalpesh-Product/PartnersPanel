import multer from "multer";

const uploadPartnerImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) {
      callback(null, true);
      return;
    }
    callback(new Error("Only PNG, JPG or WEBP images are allowed."));
  },
});

export default uploadPartnerImage;
