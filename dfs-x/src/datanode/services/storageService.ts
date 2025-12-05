import fs from "fs";
import path from "path";

export class StorageService {
  private storagePath: string;

  constructor() {
    this.storagePath = process.env.STORAGE_PATH || path.join(__dirname, "../../data/chunks");
    this.ensureStoragePath();
  }

  private ensureStoragePath(): void {
    if (!fs.existsSync(this.storagePath)) {
      fs.mkdirSync(this.storagePath, { recursive: true });
    }
  }

  public storeChunk(chunkId: string, chunkData: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      const chunkPath = path.join(this.storagePath, `${chunkId}.bin`);
      fs.writeFile(chunkPath, chunkData, (err) => {
        if (err) {
          return reject(err);
        }
        resolve();
      });
    });
  }

  public getChunk(chunkId: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunkPath = path.join(this.storagePath, `${chunkId}.bin`);
      fs.readFile(chunkPath, (err, data) => {
        if (err) {
          return reject(err);
        }
        resolve(data);
      });
    });
  }

  public deleteChunk(chunkId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const chunkPath = path.join(this.storagePath, `${chunkId}.bin`);
      fs.unlink(chunkPath, (err) => {
        if (err) {
          return reject(err);
        }
        resolve();
      });
    });
  }

  public chunkExists(chunkId: string): boolean {
    const chunkPath = path.join(this.storagePath, `${chunkId}.bin`);
    return fs.existsSync(chunkPath);
  }
}
