import { Request, Response } from "express";
import { StorageService } from "../services/storageService";

export class ChunkController {
  private storageService: StorageService;

  constructor() {
    this.storageService = new StorageService();
  }

  public storeChunk = async (req: Request, res: Response): Promise<void> => {
    try {
      const { chunkId, data } = req.body; // Ganti chunkData ke data

      if (!chunkId || !data) {
        res.status(400).json({ error: "chunkId and data are required" });
        return;
      }

      const buffer = Buffer.from(data, "base64");
      await this.storageService.storeChunk(chunkId, buffer);

      console.log(`Chunk ${chunkId} stored, size: ${buffer.length} bytes`);

      res.status(201).json({ success: true, chunkId, size: buffer.length });
    } catch (error) {
      console.error("Store chunk error:", error);
      res.status(500).json({ error: "Failed to store chunk" });
    }
  };

  public getChunk = async (req: Request, res: Response): Promise<void> => {
    try {
      const { chunkId } = req.params;

      // Cek dulu apakah chunk ada
      if (!this.storageService.chunkExists(chunkId)) {
        console.log(`Chunk ${chunkId} not found`);
        res.status(404).json({ error: "Chunk not found" });
        return;
      }

      const chunkData = await this.storageService.getChunk(chunkId);

      console.log(`Chunk ${chunkId} retrieved, size: ${chunkData.length} bytes`);

      // Return sebagai base64 string langsung
      res.status(200).send(chunkData.toString("base64"));
    } catch (error) {
      console.error("Get chunk error:", error);
      res.status(500).json({ error: "Failed to get chunk" });
    }
  };

  public healthCheck = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json({ status: "ok", service: "datanode" });
  };
}

export default ChunkController;
