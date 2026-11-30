import multer from "multer";
import { BadRequestError } from "../utils/errors";

export const csvUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2 MB limit
    files: 1,
  },
  fileFilter(_req, file, cb) {
    const isCsv =
      file.mimetype === "text/csv" ||
      file.mimetype === "application/vnd.ms-excel" ||
      file.originalname.toLowerCase().endsWith(".csv");

    if (!isCsv) {
      cb(new BadRequestError("Only .csv files are allowed", "INVALID_FILE_TYPE"));
      return;
    }
    cb(null, true);
  },
});
