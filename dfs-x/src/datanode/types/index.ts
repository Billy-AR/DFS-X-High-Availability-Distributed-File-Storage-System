export interface Chunk {
    id: number;
    index: number;
    size: number;
    dataNodeIds: string[];
}

export interface DataNode {
    id: string;
    address: string;
    status: 'ONLINE' | 'OFFLINE';
}

export interface UploadResponse {
    fileId: number;
    totalChunks: number;
    chunkSize: number;
}

export interface DownloadResponse {
    fileId: number;
    chunks: Chunk[];
}