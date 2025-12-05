export interface FileMetadata {
    id: number;
    filename: string;
    totalChunks: number;
    status: 'UPLOADING' | 'COMPLETED';
}

export interface ChunkMetadata {
    id: number;
    fileId: number;
    index: number;
    size: number;
}

export interface ChunkLocation {
    chunkId: number;
    nodeId: number;
}

export interface NodeMetadata {
    id: number;
    name: string;
    address: string;
    status: 'ONLINE' | 'OFFLINE';
}