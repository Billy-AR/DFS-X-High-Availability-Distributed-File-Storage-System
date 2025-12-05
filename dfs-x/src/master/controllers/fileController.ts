import { Request, Response } from "express";
import { Database } from "../db/connection";
import { ChunkService } from "../services/chunkService";
import axios from "axios";

export class FileController {
  private db: Database;
  private chunkService: ChunkService;
  private chunkSize: number = 1024 * 1024; // 1MB per chunk
  private minReplicationFactor: number = 2; // Minimum replicas per chunk

  constructor() {
    this.db = new Database();
    this.chunkService = new ChunkService(this.db);
  }

  /**
   * MULTI-REPLICA SYNC: Upload file dengan replikasi ke SEMUA DataNode online
   * Setiap chunk disimpan ke semua node untuk High-Availability
   */
  public upload = async (req: Request, res: Response): Promise<void> => {
    try {
      const file = req.file;

      if (!file) {
        res.status(400).json({ error: "No file uploaded" });
        return;
      }

      console.log(`Uploading file: ${file.originalname}, size: ${file.size}`);

      // 1. Hitung jumlah chunks
      const totalChunks = Math.ceil(file.size / this.chunkSize);

      // 2. Simpan metadata file ke database
      const fileRecord = await this.db.insert("files", {
        filename: file.originalname,
        total_chunks: totalChunks,
        status: "UPLOADING",
      });

      console.log(`File record created: ${fileRecord.id}`);

      // 3. Ambil SEMUA node yang online (Multi-Replica)
      const nodes = await this.db.query<any>("SELECT * FROM nodes WHERE status = 'ONLINE'");

      if (nodes.length === 0) {
        res.status(500).json({ error: "No available datanode" });
        return;
      }

      console.log(`Found ${nodes.length} online nodes for replication`);

      // Track replication stats
      const replicationStats = {
        totalChunks: totalChunks,
        nodesUsed: nodes.length,
        successfulReplications: 0,
        failedReplications: 0,
      };

      // 4. Split file jadi chunks dan kirim ke SEMUA datanode (Multi-Replica Sync)
      const buffer = file.buffer;
      for (let i = 0; i < totalChunks; i++) {
        const start = i * this.chunkSize;
        const end = Math.min(start + this.chunkSize, file.size);
        const chunkData = buffer.slice(start, end);

        // Generate unique chunk_id untuk datanode
        const chunkIdStr = `${fileRecord.id}_${i}_${Date.now()}`;

        // Simpan chunk metadata ke database
        const chunk = await this.db.insert("chunks", {
          file_id: fileRecord.id,
          chunk_index: i,
          chunk_id: chunkIdStr,
        });

        // MULTI-REPLICA: Kirim chunk ke SEMUA online nodes
        const replicationPromises = nodes.map(async (node: any) => {
          try {
            await axios.post(
              `http://${node.address}/chunks/store`,
              {
                chunkId: chunkIdStr,
                data: chunkData.toString("base64"),
              },
              { timeout: 30000 }
            );

            // Record chunk location in chunk_locations table
            await this.db.insert("chunk_locations", {
              chunk_id: chunk.id,
              node_id: node.id,
            });

            console.log(`Chunk ${i} replicated to node ${node.name} (${node.address})`);
            return { success: true, node: node.name };
          } catch (err: any) {
            console.error(`Failed to replicate chunk ${i} to node ${node.name}:`, err.message);
            return { success: false, node: node.name };
          }
        });

        // Wait for all replications of this chunk
        const results = await Promise.all(replicationPromises);
        const successCount = results.filter((r) => r.success).length;

        if (successCount > 0) {
          replicationStats.successfulReplications += successCount;
          console.log(`Chunk ${i} successfully replicated to ${successCount}/${nodes.length} nodes`);
        } else {
          replicationStats.failedReplications++;
          console.error(`Chunk ${i} failed to replicate to any node!`);
        }
      }

      // 5. Update status file
      const finalStatus = replicationStats.failedReplications === 0 ? "COMPLETED" : "PARTIAL";
      await this.db.query("UPDATE files SET status = $1 WHERE id = $2", [finalStatus, fileRecord.id]);

      res.json({
        success: true,
        fileId: fileRecord.id,
        filename: file.originalname,
        size: file.size,
        totalChunks: totalChunks,
        status: finalStatus,
        replication: {
          nodesUsed: nodes.length,
          successfulReplications: replicationStats.successfulReplications,
          failedReplications: replicationStats.failedReplications,
        },
      });
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({ error: "Failed to upload file" });
    }
  };

  /**
   * HIGH-AVAILABILITY DOWNLOAD: Coba multiple nodes sampai berhasil
   * Menggunakan chunk_locations untuk tahu node mana yang punya chunk
   */
  public download = async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;

      // 1. Ambil metadata file
      const files = await this.db.query<any>("SELECT * FROM files WHERE id = $1", [id]);

      if (files.length === 0) {
        res.status(404).json({ error: "File not found" });
        return;
      }

      const file = files[0];

      // 2. Ambil semua chunks dengan lokasi node-nya (JOIN dengan chunk_locations dan nodes)
      const chunks = await this.db.query<any>(
        `SELECT c.*, cl.node_id, n.address as node_address, n.name as node_name, n.status as node_status
         FROM chunks c
         LEFT JOIN chunk_locations cl ON c.id = cl.chunk_id
         LEFT JOIN nodes n ON cl.node_id = n.id
         WHERE c.file_id = $1
         ORDER BY c.chunk_index, n.status DESC`,
        [id]
      );

      // Group chunks by chunk_index with their locations
      const chunkMap = new Map<number, { chunk: any; locations: any[] }>();
      for (const row of chunks) {
        if (!chunkMap.has(row.chunk_index)) {
          chunkMap.set(row.chunk_index, {
            chunk: { id: row.id, chunk_id: row.chunk_id, chunk_index: row.chunk_index },
            locations: [],
          });
        }
        if (row.node_id) {
          chunkMap.get(row.chunk_index)!.locations.push({
            node_id: row.node_id,
            address: row.node_address,
            name: row.node_name,
            status: row.node_status,
          });
        }
      }

      // Fallback: Jika chunk_locations kosong, coba semua online nodes
      const onlineNodes = await this.db.query<any>("SELECT * FROM nodes WHERE status = 'ONLINE'");

      // 3. Download dan reassemble chunks dengan HIGH-AVAILABILITY (try multiple nodes)
      const buffers: Buffer[] = [];
      const sortedChunks = Array.from(chunkMap.entries()).sort((a, b) => a[0] - b[0]);

      for (const [chunkIndex, { chunk, locations }] of sortedChunks) {
        let chunkData: Buffer | null = null;
        let retrieved = false;

        // Prioritaskan lokasi dari chunk_locations, filter ONLINE nodes dulu
        const sortedLocations = locations.filter((loc) => loc.status === "ONLINE").concat(locations.filter((loc) => loc.status !== "ONLINE"));

        // Jika tidak ada lokasi tersimpan, coba semua online nodes (fallback)
        const nodesToTry = sortedLocations.length > 0 ? sortedLocations : onlineNodes;

        // HIGH-AVAILABILITY: Coba setiap node sampai berhasil
        for (const node of nodesToTry) {
          const nodeAddress = node.address;
          const nodeName = node.name;

          try {
            console.log(`Trying to get chunk ${chunk.chunk_id} from node ${nodeName} (${nodeAddress})`);
            const response = await axios.get(`http://${nodeAddress}/chunks/${chunk.chunk_id}`, {
              timeout: 10000,
            });
            chunkData = Buffer.from(response.data, "base64");
            retrieved = true;
            console.log(`Successfully retrieved chunk ${chunkIndex} from node ${nodeName}`);
            break; // Success, no need to try other nodes
          } catch (err: any) {
            console.warn(`Failed to get chunk ${chunkIndex} from node ${nodeName}: ${err.message}`);
            // Continue to try next node
          }
        }

        if (!retrieved || !chunkData) {
          console.error(`Failed to retrieve chunk ${chunkIndex} from any node`);
          res.status(500).json({
            error: `Failed to retrieve chunk ${chunkIndex}`,
            triedNodes: nodesToTry.map((n: any) => n.name || n.address),
          });
          return;
        }

        buffers.push(chunkData);
      }

      // 4. Gabungkan semua chunks
      const fileBuffer = Buffer.concat(buffers);

      // 5. Kirim file
      res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
      res.setHeader("Content-Type", "application/octet-stream");
      res.send(fileBuffer);
    } catch (error) {
      console.error("Download error:", error);
      res.status(500).json({ error: "Failed to download file" });
    }
  };

  // Keep endpoint lama untuk backward compatibility
  public uploadInit = async (req: Request, res: Response): Promise<void> => {
    try {
      const { filename, size } = req.body;

      if (!filename || !size) {
        res.status(400).json({ error: "filename and size are required" });
        return;
      }

      const totalChunks = Math.ceil(size / this.chunkSize);

      const file = await this.db.insert("files", {
        filename: filename,
        total_chunks: totalChunks,
        status: "UPLOADING",
      });

      res.json({
        fileId: file.id,
        filename: file.filename,
        totalChunks: totalChunks,
        chunkSize: this.chunkSize,
        status: file.status,
      });
    } catch (error) {
      console.error("Upload init error:", error);
      res.status(500).json({ error: "Failed to initialize upload" });
    }
  };

  public uploadChunk = async (req: Request, res: Response): Promise<void> => {
    try {
      const { fileId, chunkIndex, data } = req.body;

      if (!fileId || chunkIndex === undefined || !data) {
        res.status(400).json({ error: "fileId, chunkIndex, and data are required" });
        return;
      }

      // Generate unique chunk_id
      const chunkIdStr = `${fileId}_${chunkIndex}_${Date.now()}`;

      const chunk = await this.db.insert("chunks", {
        file_id: fileId,
        chunk_index: chunkIndex,
        chunk_id: chunkIdStr,
      });

      res.json({ success: true, chunkId: chunk.id, chunk_id: chunkIdStr });
    } catch (error) {
      console.error("Upload chunk error:", error);
      res.status(500).json({ error: "Failed to upload chunk" });
    }
  };
}

export default FileController;
