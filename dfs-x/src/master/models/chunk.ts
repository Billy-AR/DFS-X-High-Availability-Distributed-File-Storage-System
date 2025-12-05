// Chunk interface - represents a chunk of a file in the distributed file system
export interface Chunk {
  id: number;
  fileId: number;
  index: number;
  size: number;
  location: string[];
  status: "PENDING" | "STORED" | "FAILED";
  createdAt: Date;
  updatedAt: Date;
}
