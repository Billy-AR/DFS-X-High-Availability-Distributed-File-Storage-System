import axios from "axios";

export interface UploadRequest {
  filename: string;
  size: number;
  data: string; // base64 encoded file data
}

export interface UploadInitResponse {
  fileId: number;
  chunkSize: number;
  totalChunks: number;
}

export class UploadService {
  private masterUrl: string;

  constructor(masterUrl: string) {
    this.masterUrl = masterUrl;
  }

  async uploadFile(request: UploadRequest): Promise<{ fileId: number; message: string }> {
    const initResponse = await this.initiateUpload(request.filename, request.size);
    const { fileId, chunkSize, totalChunks } = initResponse;

    const fileBuffer = Buffer.from(request.data, "base64");

    for (let i = 0; i < totalChunks; i++) {
      const chunk = this.getChunk(fileBuffer, i, chunkSize);
      await this.uploadChunk(fileId, i, chunk);
    }

    return { fileId, message: "Upload completed successfully" };
  }

  private async initiateUpload(filename: string, size: number): Promise<UploadInitResponse> {
    const response = await axios.post(`${this.masterUrl}/files/upload-init`, {
      filename,
      size,
    });
    return response.data;
  }

  private getChunk(fileBuffer: Buffer, index: number, chunkSize: number): Buffer {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, fileBuffer.length);
    return fileBuffer.slice(start, end);
  }

  private async uploadChunk(fileId: number, chunkIndex: number, chunk: Buffer): Promise<void> {
    await axios.post(`${this.masterUrl}/files/upload-chunk`, {
      fileId,
      chunkIndex,
      chunkData: chunk.toString("base64"),
    });
  }
}
