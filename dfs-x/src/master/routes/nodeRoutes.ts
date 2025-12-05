import { Router } from "express";
import { NodeController } from "../controllers/nodeController";

const router = Router();
const nodeController = new NodeController();

// Route for registering a new node
router.post("/register", nodeController.registerNode);

// Route for health check of nodes
router.get("/health", nodeController.checkHealth);

// Route for getting all nodes
router.get("/", nodeController.getNodes);

export default router;
