import axios from "axios";

export class DownloadService {
  private masterUrl: string;

  constructor(masterUrl: string) {
    this.masterUrl = masterUrl;
  }

  async downloadFile(fileId: number): Promise<Buffer> {
    const response = await axios.get(`${this.masterUrl}/files/${fileId}/download`, {
      responseType: "arraybuffer",
      headers: {
        Accept: "application/octet-stream",
      },
    });

    if (response.status !== 200) {
      throw new Error(`Failed to download file: ${response.statusText}`);
    }

    return Buffer.from(response.data);
  }
}
