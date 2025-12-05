import { Router } from "express";
import multer from "multer";
import { FileController } from "../controllers/fileController";

const router = Router();
const fileController = new FileController();

// Setup multer untuk handle file upload
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }, // Max 100MB
});

// Route upload file langsung (RECOMMENDED)
router.post("/upload", upload.single("file"), fileController.upload);

// Route download file
router.get("/:id/download", fileController.download);

// Route lama (untuk backward compatibility)
router.post("/upload-init", fileController.uploadInit);
router.post("/upload-chunk", fileController.uploadChunk);

export default router;
