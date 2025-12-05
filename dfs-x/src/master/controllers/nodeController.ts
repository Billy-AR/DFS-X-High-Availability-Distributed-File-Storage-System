import { Request, Response } from "express";
import { NodeService } from "../services/healthCheckService";

export class NodeController {
  private nodeService: NodeService;

  constructor() {
    this.nodeService = new NodeService();
  }

  public registerNode = async (req: Request, res: Response): Promise<void> => {
    try {
      const { name, address } = req.body;
      const result = await this.nodeService.registerNode(name, address);
      res.status(201).json(result);
    } catch (error) {
      res.status(500).json({ message: "Error registering node", error });
    }
  };

  public checkHealth = async (req: Request, res: Response): Promise<void> => {
    try {
      const healthStatus = await this.nodeService.checkHealth();
      res.status(200).json(healthStatus);
    } catch (error) {
      res.status(500).json({ message: "Error checking health", error });
    }
  };

  public getNodes = async (req: Request, res: Response): Promise<void> => {
    try {
      const nodes = await this.nodeService.getNodes();
      res.status(200).json(nodes);
    } catch (error) {
      res.status(500).json({ message: "Error fetching nodes", error });
    }
  };
}

export default NodeController;
