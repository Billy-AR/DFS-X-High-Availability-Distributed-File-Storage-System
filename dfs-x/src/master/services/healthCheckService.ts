import axios from "axios";
import { Node } from "../models/node";
import { Database } from "../db/connection";
import { ReplicationService } from "./replicationService";

/**
 * HEALTH CHECK SERVICE with AUTOMATIC FAULT RECOVERY
 * - Periodically checks DataNode health
 * - Updates node status in database
 * - Triggers re-replication when nodes go offline/online
 */
export class HealthCheckService {
  private db: Database;
  private replicationService: ReplicationService;
  private healthCheckInterval: NodeJS.Timeout | null = null;
  private checkIntervalMs: number = 30000; // 30 seconds

  constructor(db?: Database) {
    this.db = db || new Database();
    this.replicationService = new ReplicationService(this.db);
  }

  /**
   * Start periodic health checks with automatic fault recovery
   */
  public startPeriodicHealthCheck(): void {
    if (this.healthCheckInterval) {
      return; // Already running
    }

    console.log(`Starting periodic health check (every ${this.checkIntervalMs / 1000}s)`);

    // Run immediately first
    this.checkHealthAndRecover();

    // Then run periodically
    this.healthCheckInterval = setInterval(() => {
      this.checkHealthAndRecover();
    }, this.checkIntervalMs);
  }

  /**
   * Stop periodic health checks
   */
  public stopPeriodicHealthCheck(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
      console.log("Stopped periodic health check");
    }
  }

  /**
   * Check health and trigger automatic fault recovery if needed
   */
  public async checkHealthAndRecover(): Promise<{
    healthStatus: Record<string, boolean>;
    statusChanges: { node: string; oldStatus: string; newStatus: string }[];
    replicationResult?: any;
  }> {
    const result = {
      healthStatus: {} as Record<string, boolean>,
      statusChanges: [] as { node: string; oldStatus: string; newStatus: string }[],
      replicationResult: undefined as any,
    };

    try {
      const nodes = await this.db.query<Node>("SELECT * FROM nodes");

      const healthCheckPromises = nodes.map(async (node: Node) => {
        const oldStatus = node.status;
        let newStatus = oldStatus;
        let isHealthy = false;

        try {
          const response = await axios.get(`http://${node.address}/health`, { timeout: 5000 });
          isHealthy = response.status === 200;
          newStatus = "ONLINE";
        } catch (error) {
          isHealthy = false;
          newStatus = "OFFLINE";
        }

        result.healthStatus[node.name] = isHealthy;

        // Update status if changed
        if (oldStatus !== newStatus) {
          await this.db.query("UPDATE nodes SET status = $1 WHERE id = $2", [newStatus, node.id]);
          result.statusChanges.push({
            node: node.name,
            oldStatus: oldStatus,
            newStatus: newStatus,
          });
          console.log(`Node ${node.name} status changed: ${oldStatus} -> ${newStatus}`);
        }
      });

      await Promise.all(healthCheckPromises);

      // AUTOMATIC FAULT RECOVERY: If any status changed, check replication
      if (result.statusChanges.length > 0) {
        console.log("Node status changes detected, checking replication...");

        // Clean up locations for offline nodes
        await this.replicationService.cleanupOfflineNodeLocations();

        // Check and repair under-replicated chunks
        result.replicationResult = await this.replicationService.checkAndRepairReplication();

        if (result.replicationResult.repairedChunks > 0) {
          console.log(`Automatic fault recovery: repaired ${result.replicationResult.repairedChunks} chunk replicas`);
        }
      }

      return result;
    } catch (error: any) {
      console.error("Health check failed:", error.message);
      return result;
    }
  }

  /**
   * Basic health check without recovery (for API endpoint)
   */
  public async checkHealth(): Promise<Record<string, boolean>> {
    const nodes = await this.db.query<Node>("SELECT * FROM nodes");
    const healthStatus: Record<string, boolean> = {};

    const healthCheckPromises = nodes.map(async (node: Node) => {
      try {
        const response = await axios.get(`http://${node.address}/health`, { timeout: 5000 });
        healthStatus[node.name] = response.status === 200;

        if (response.status === 200) {
          await this.db.query("UPDATE nodes SET status = $1 WHERE id = $2", ["ONLINE", node.id]);
        }
      } catch (error) {
        healthStatus[node.name] = false;
        await this.db.query("UPDATE nodes SET status = $1 WHERE id = $2", ["OFFLINE", node.id]);
      }
    });

    await Promise.all(healthCheckPromises);
    return healthStatus;
  }

  public async registerNode(name: string, address: string): Promise<Node> {
    // Check if node already exists
    const existing = await this.db.query<Node>("SELECT * FROM nodes WHERE address = $1", [address]);
    if (existing.length > 0) {
      // Update existing node to online
      await this.db.query("UPDATE nodes SET status = $1, name = $2 WHERE id = $3", ["ONLINE", name, existing[0].id]);
      return existing[0];
    }

    const result = await this.db.insert("nodes", {
      name,
      address,
      status: "ONLINE",
    });
    return result as Node;
  }

  public async getNodes(): Promise<Node[]> {
    return await this.db.query<Node>("SELECT * FROM nodes");
  }

  /**
   * Get detailed node status with chunk counts
   */
  public async getDetailedNodeStatus(): Promise<any[]> {
    return await this.db.query<any>(
      `SELECT n.*, 
              COUNT(DISTINCT cl.chunk_id) as chunks_stored
       FROM nodes n
       LEFT JOIN chunk_locations cl ON n.id = cl.node_id
       GROUP BY n.id, n.name, n.address, n.status`
    );
  }
}

// Also export as NodeService for backward compatibility
export { HealthCheckService as NodeService };
