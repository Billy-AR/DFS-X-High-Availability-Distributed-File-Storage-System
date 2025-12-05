import express, { Request, Response } from "express";
import { UploadService } from "./services/uploadService";
import { DownloadService } from "./services/downloadService";

const app = express();
const PORT = process.env.PORT || 3000;
const MASTER_URL = process.env.MASTER_URL || "http://localhost:5000";

// Middleware to parse JSON requests
app.use(express.json());

// Initialize services
const uploadService = new UploadService(MASTER_URL);
const downloadService = new DownloadService(MASTER_URL);

// Routes for uploading files
app.post("/upload", async (req: Request, res: Response) => {
  try {
    const result = await uploadService.uploadFile(req.body);
    res.status(200).json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Routes for downloading files
app.get("/download/:fileId", async (req: Request, res: Response) => {
  try {
    const fileData = await downloadService.downloadFile(parseInt(req.params.fileId));
    res.status(200).send(fileData);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
  res.status(200).json({ status: "Client is healthy" });
});

// Start the client application
app.listen(PORT, () => {
  console.log(`Client application is running on http://localhost:${PORT}`);
});
