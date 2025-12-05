// Node interface - represents a data node in the distributed file system
export interface Node {
  id: number;
  name: string;
  address: string;
  status: "ONLINE" | "OFFLINE" | "MAINTENANCE";
  createdAt?: Date;
  updatedAt?: Date;
}
