import express from "express";
import bodyParser from "body-parser";
import chunkRoutes from "./routes/chunkRoutes";
import axios from "axios";
import os from "os";

const app = express();
const PORT = process.env.PORT || 4000;
const MASTER_URL = process.env.MASTER_URL || "http://master-service:5000";
const NODE_NAME = process.env.NODE_NAME || `datanode-${os.hostname()}`;
const NODE_ADDRESS = process.env.NODE_ADDRESS || `${os.hostname()}:${PORT}`;

// Middleware
app.use(bodyParser.json({ limit: "50mb" }));
app.use(bodyParser.urlencoded({ extended: true, limit: "50mb" }));

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "datanode",
    nodeName: NODE_NAME,
    nodeAddress: NODE_ADDRESS,
  });
});

// Routes
app.use("/chunks", chunkRoutes);

/**
 * SELF-REGISTRATION: DataNode registers itself to Master on startup
 */
async function registerWithMaster(retries = 5, delay = 5000): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      console.log(`Attempting to register with Master at ${MASTER_URL} (attempt ${i + 1}/${retries})`);
      const response = await axios.post(
        `${MASTER_URL}/nodes/register`,
        {
          name: NODE_NAME,
          address: NODE_ADDRESS,
        },
        { timeout: 10000 }
      );
      console.log(`Successfully registered with Master as: ${NODE_NAME} (${NODE_ADDRESS})`);
      console.log(`Registration response:`, response.data);
      return;
    } catch (error: any) {
      console.warn(`Failed to register with Master: ${error.message}`);
      if (i < retries - 1) {
        console.log(`Retrying in ${delay / 1000} seconds...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  console.error(`Failed to register with Master after ${retries} attempts. Will continue without registration.`);
}

// Start the server
app.listen(PORT, () => {
  console.log(`Data Node server is running on port ${PORT}`);
  console.log(`Node Name: ${NODE_NAME}`);
  console.log(`Node Address: ${NODE_ADDRESS}`);
  console.log(`Master URL: ${MASTER_URL}`);

  // Register with master after short delay (allow Master to start)
  setTimeout(() => {
    registerWithMaster();
  }, 3000);
});
