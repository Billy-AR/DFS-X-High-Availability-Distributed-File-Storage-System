export function hashChunk(chunk: Buffer): string {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(chunk).digest('hex');
}

export function validateChunk(chunk: Buffer, expectedHash: string): boolean {
    const hash = hashChunk(chunk);
    return hash === expectedHash;
}