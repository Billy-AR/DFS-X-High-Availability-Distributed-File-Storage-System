import { Router } from "express";
import { ChunkController } from "../controllers/chunkController";

const router = Router();
const chunkController = new ChunkController();

// Route to store a chunk
router.post("/store", chunkController.storeChunk);

// Route to retrieve a chunk by its ID
router.get("/:chunkId", chunkController.getChunk);

// Route to check the health of the data node
router.get("/health", chunkController.healthCheck);

export default router;
