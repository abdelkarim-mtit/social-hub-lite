import { createReadStream, type ReadStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Injectable } from "@nestjs/common";

// Local-disk storage. Keys are server-generated (never user input), so there is
// no path-traversal risk. Swap this implementation for S3 later without touching
// the domain — the interface is the contract.
@Injectable()
export class StorageService {
  private readonly root =
    process.env.STORAGE_DIR ?? resolve(process.cwd(), "data", "uploads");

  private pathFor(key: string): string {
    return resolve(this.root, key);
  }

  async save(key: string, data: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }

  readStream(key: string): ReadStream {
    return createReadStream(this.pathFor(key));
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.pathFor(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }
}
