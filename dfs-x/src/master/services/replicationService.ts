import axios from "axios";
import { ChunkLocation } from "../models/chunkLocation";
import { Node } from "../models/node";
import { Database } from "../db/connection";

/**
 * AUTOMATIC FAULT RECOVERY SERVICE
 * - Monitors chunk replication levels
 * - Re-replicates chunks when nodes go offline
 * - Ensures minimum replication factor is maintained
 */
export class ReplicationService {
  private db: Database;
  private minReplicationFactor: number = 2;

  constructor(db?: Database) {
    this.db = db || new Database();
  }

  /**
   * AUTOMATIC FAULT RECOVERY: Check and fix under-replicated chunks
   * Called periodically or when a node status changes
   */
  async checkAndRepairReplication(): Promise<{
    checkedChunks: number;
    repairedChunks: number;
    errors: string[];
  }> {
    const result = {
      checkedChunks: 0,
      repairedChunks: 0,
      errors: [] as string[],
    };

    try {
      // Get all online nodes
      const onlineNodes = await this.db.query<Node>("SELECT * FROM nodes WHERE status = 'ONLINE'");

      if (onlineNodes.length === 0) {
        result.errors.push("No online nodes available for replication");
        return result;
      }

      // Find under-replicated chunks (chunks with fewer locations than online nodes)
      const underReplicatedChunks = await this.db.query<any>(
        `SELECT c.id, c.chunk_id, c.file_id, c.chunk_index, 
                COUNT(cl.node_id) as current_replicas
         FROM chunks c
         LEFT JOIN chunk_locations cl ON c.id = cl.chunk_id
         LEFT JOIN nodes n ON cl.node_id = n.id AND n.status = 'ONLINE'
         GROUP BY c.id, c.chunk_id, c.file_id, c.chunk_index
         HAVING COUNT(cl.node_id) < $1`,
        [onlineNodes.length]
      );

      console.log(`Found ${underReplicatedChunks.length} under-replicated chunks`);

      for (const chunk of underReplicatedChunks) {
        result.checkedChunks++;

        // Get nodes that already have this chunk
        const existingLocations = await this.db.query<any>(
          `SELECT cl.node_id, n.address, n.name, n.status 
           FROM chunk_locations cl 
           JOIN nodes n ON cl.node_id = n.id 
           WHERE cl.chunk_id = $1`,
          [chunk.id]
        );

        const nodesWithChunk = existingLocations.filter((loc: any) => loc.status === "ONLINE");
        const nodeIdsWithChunk = new Set(nodesWithChunk.map((loc: any) => loc.node_id));

        // Find nodes that need the chunk
        const nodesNeedingChunk = onlineNodes.filter((node) => !nodeIdsWithChunk.has(node.id));

        if (nodesNeedingChunk.length === 0 || nodesWithChunk.length === 0) {
          if (nodesWithChunk.length === 0) {
            result.errors.push(`Chunk ${chunk.chunk_id} has no online replicas - DATA LOSS!`);
          }
          continue;
        }

        // Get chunk data from a node that has it
        let chunkData: Buffer | null = null;
        for (const sourceNode of nodesWithChunk) {
          try {
            const response = await axios.get(`http://${sourceNode.address}/chunks/${chunk.chunk_id}`, {
              timeout: 10000,
            });
            chunkData = Buffer.from(response.data, "base64");
            console.log(`Retrieved chunk ${chunk.chunk_id} from ${sourceNode.name} for re-replication`);
            break;
          } catch (err: any) {
            console.warn(`Failed to get chunk ${chunk.chunk_id} from ${sourceNode.name}: ${err.message}`);
          }
        }

        if (!chunkData) {
          result.errors.push(`Could not retrieve chunk ${chunk.chunk_id} from any source node`);
          continue;
        }

        // Replicate to nodes that need it
        for (const targetNode of nodesNeedingChunk) {
          try {
            await axios.post(
              `http://${targetNode.address}/chunks/store`,
              {
                chunkId: chunk.chunk_id,
                data: chunkData.toString("base64"),
              },
              { timeout: 30000 }
            );

            // Record new location
            await this.db.insert("chunk_locations", {
              chunk_id: chunk.id,
              node_id: targetNode.id,
            });

            console.log(`Re-replicated chunk ${chunk.chunk_id} to ${targetNode.name}`);
            result.repairedChunks++;
          } catch (err: any) {
            result.errors.push(`Failed to replicate chunk ${chunk.chunk_id} to ${targetNode.name}: ${err.message}`);
          }
        }
      }

      return result;
    } catch (error: any) {
      result.errors.push(`Replication check failed: ${error.message}`);
      return result;
    }
  }

  /**
   * Clean up chunk_locations for offline/removed nodes
   */
  async cleanupOfflineNodeLocations(): Promise<number> {
    const result = await this.db.query<any>(
      `DELETE FROM chunk_locations 
       WHERE node_id IN (SELECT id FROM nodes WHERE status = 'OFFLINE')
       RETURNING id`
    );
    const deletedCount = result.length;
    if (deletedCount > 0) {
      console.log(`Cleaned up ${deletedCount} chunk locations from offline nodes`);
    }
    return deletedCount;
  }

  /**
   * Get replication status for all files
   */
  async getReplicationStatus(): Promise<any[]> {
    return await this.db.query<any>(
      `SELECT f.id as file_id, f.filename, f.total_chunks,
              COUNT(DISTINCT c.id) as chunks_in_db,
              COUNT(cl.id) as total_replicas,
              COUNT(DISTINCT cl.node_id) as nodes_with_data
       FROM files f
       LEFT JOIN chunks c ON f.id = c.file_id
       LEFT JOIN chunk_locations cl ON c.id = cl.chunk_id
       GROUP BY f.id, f.filename, f.total_chunks`
    );
  }

  /**
   * Legacy method - replicate single chunk to specified locations
   */
  async replicateChunk(chunkId: number, chunkData: Buffer): Promise<void> {
    const chunkLocations = await this.getChunkLocations(chunkId);

    for (const location of chunkLocations) {
      const nodes = await this.db.query<Node>("SELECT * FROM nodes WHERE id = $1", [location.nodeId]);
      const node = nodes[0];

      if (node && node.status === "ONLINE") {
        await this.storeChunkOnNode(chunkId, chunkData, node);
      }
    }
  }

  async replicateChunks(fileId: number): Promise<void> {
    const chunks = await this.db.query<{ id: number }>("SELECT id FROM chunks WHERE file_id = $1", [fileId]);

    for (const chunk of chunks) {
      await this.replicateChunk(chunk.id, Buffer.alloc(0));
    }
  }

  private async storeChunkOnNode(chunkId: number, chunkData: Buffer, node: Node): Promise<void> {
    try {
      await axios.post(
        `http://${node.address}/chunks/store`,
        {
          chunkId,
          data: chunkData.toString("base64"),
        },
        { timeout: 30000 }
      );
    } catch (error) {
      console.error(`Failed to replicate chunk ${chunkId} to node ${node.name}:`, error);
    }
  }

  async getChunkLocations(chunkId: number): Promise<ChunkLocation[]> {
    return await this.db.query<ChunkLocation>("SELECT * FROM chunk_locations WHERE chunk_id = $1", [chunkId]);
  }
}
