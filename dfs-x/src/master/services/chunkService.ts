import { Chunk } from "../models/chunk";
import { ChunkLocation } from "../models/chunkLocation";
import { File } from "../models/file";
import { Database } from "../db/connection";
import { Readable } from "stream";

export class ChunkService {
  private db: Database;
  // FIX: Definisikan properti ini
  public chunkSize: number = 1024 * 1024; // 1MB default

  constructor(db?: Database) {
    this.db = db || new Database();
  }

  public async splitFileIntoChunks(file: File, chunkSize?: number): Promise<Chunk[]> {
    // Logic split file...
    const size = chunkSize || this.chunkSize;
    const totalChunks = Math.ceil(file.size / size);
    const chunks: Chunk[] = [];

    for (let i = 0; i < totalChunks; i++) {
      const chunk: Chunk = {
        id: i,
        fileId: file.id,
        index: i,
        size: Math.min(size, file.size - i * size),
        location: [],
        status: "PENDING",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      chunks.push(chunk);
    }
    return chunks;
  }

  public async storeChunk(fileId: number, chunkIndex: number, chunkData: Buffer): Promise<void> {
    await this.db.insert("chunks", {
      file_id: fileId,
      chunk_index: chunkIndex,
      size: chunkData.length,
      status: "STORED",
    });
  }

  public async storeChunkMetadata(chunks: Chunk[]): Promise<void> {
    for (const chunk of chunks) {
      await this.db.insert("chunks", {
        file_id: chunk.fileId,
        chunk_index: chunk.index,
        size: chunk.size,
        status: chunk.status,
      });
    }
  }

  public async getChunkLocations(chunkId: number): Promise<ChunkLocation[]> {
    return await this.db.query<ChunkLocation>("SELECT * FROM chunk_locations WHERE chunk_id = $1", [chunkId]);
  }

  public async getChunksForFile(fileId: number): Promise<Chunk[]> {
    return await this.db.query<Chunk>("SELECT * FROM chunks WHERE file_id = $1 ORDER BY chunk_index", [fileId]);
  }

  public async checkUploadComplete(fileId: number): Promise<boolean> {
    const result = await this.db.query<{ total: number; stored: number }>(
      `SELECT 
                (SELECT total_chunks FROM files WHERE id = $1) as total,
                COUNT(*) as stored 
             FROM chunks WHERE file_id = $1 AND status = 'STORED'`,
      [fileId]
    );
    return result[0]?.total === result[0]?.stored;
  }

  public async reassembleChunks(chunks: Chunk[]): Promise<Readable> {
    // Create a readable stream from chunks
    const stream = new Readable({
      read() {},
    });

    // In production, this would fetch actual chunk data from data nodes
    for (const chunk of chunks) {
      // Placeholder: push chunk data to stream
      stream.push(Buffer.alloc(chunk.size));
    }
    stream.push(null);

    return stream;
  }

  public async updateChunkStatus(chunkId: number, status: string): Promise<void> {
    await this.db.update("chunks", { status }, { id: chunkId });
  }
}
