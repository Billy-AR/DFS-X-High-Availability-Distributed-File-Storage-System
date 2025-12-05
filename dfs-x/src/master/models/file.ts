// File interface - represents a file stored in the distributed file system
export interface File {
  id: number;
  filename: string;
  size: number;
  totalChunks: number;
  status: "UPLOADING" | "COMPLETED" | "FAILED";
  createdAt?: Date;
  updatedAt?: Date;
}
