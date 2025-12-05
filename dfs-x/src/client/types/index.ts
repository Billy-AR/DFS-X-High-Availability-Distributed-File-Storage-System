export interface UploadFileRequest {
    filename: string;
    size: number;
}

export interface UploadChunkRequest {
    fileId: number;
    chunkIndex: number;
    chunkData: Buffer;
}

export interface DownloadFileResponse {
    filename: string;
    fileData: Buffer;
}

export interface NodeStatus {
    name: string;
    address: string;
    isHealthy: boolean;
}

export interface ChunkLocation {
    chunkId: number;
    nodes: string[];
}