import express from "express";
import bodyParser from "body-parser";
import fileRoutes from "./routes/fileRoutes";
import nodeRoutes from "./routes/nodeRoutes";
import { Database } from "./db/connection";
import { HealthCheckService } from "./services/healthCheckService";
import { ReplicationService } from "./services/replicationService";

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Routes
app.use("/files", fileRoutes);
app.use("/nodes", nodeRoutes);

// Initialize services
const db = new Database();
const healthCheckService = new HealthCheckService(db);
const replicationService = new ReplicationService(db);

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "master" });
});

// Cluster health status endpoint
app.get("/cluster/health", async (req, res) => {
  try {
    const healthStatus = await healthCheckService.checkHealth();
    const nodes = await healthCheckService.getDetailedNodeStatus();
    res.json({
      status: "ok",
      nodes: nodes,
      healthStatus: healthStatus,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Trigger manual replication check
app.post("/cluster/repair", async (req, res) => {
  try {
    const result = await replicationService.checkAndRepairReplication();
    res.json({
      status: "ok",
      ...result,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get replication status
app.get("/cluster/replication", async (req, res) => {
  try {
    const status = await replicationService.getReplicationStatus();
    res.json({
      status: "ok",
      files: status,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Test database connection on startup
db.testConnection()
  .then((connected) => {
    if (connected) {
      console.log("Database connected successfully");

      // Start periodic health check with automatic fault recovery
      healthCheckService.startPeriodicHealthCheck();
    } else {
      console.log("Database connection failed, but server will continue...");
    }
  })
  .catch((err) => {
    console.error("Database connection error:", err);
  });

// Start the server
app.listen(PORT, () => {
  console.log(`Master Node server is running on http://localhost:${PORT}`);
  console.log(`Features enabled:`);
  console.log(`  - Multi-Replica Sync: Upload to ALL online DataNodes`);
  console.log(`  - High-Availability Download: Try multiple nodes until success`);
  console.log(`  - Automatic Fault Recovery: Re-replicate when nodes change status`);
});
