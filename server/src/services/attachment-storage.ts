import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { v2 as cloudinary } from "cloudinary";
import type { Environment } from "../config/env.js";

export class StorageUnavailableError extends Error {}
export class StorageObjectMissingError extends Error {}

const DEFAULT_STORAGE_TIMEOUT_MS = 15_000;

function bounded<T>(
  operation: Promise<T>,
  timeoutMs: number,
  onTimeout?: () => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      onTimeout?.();
      reject(new StorageUnavailableError("Attachment operation timed out."));
    }, timeoutMs);
    operation.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

export interface AttachmentStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
}

export function opaqueStorageKey(): string {
  return randomBytes(32).toString("hex");
}

export class CloudinaryAttachmentStorage implements AttachmentStorage {
  constructor(
    cloudName: string,
    apiKey: string,
    apiSecret: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly client: typeof cloudinary = cloudinary,
    private readonly timeoutMs = DEFAULT_STORAGE_TIMEOUT_MS,
  ) {
    this.client.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
  }

  async put(key: string, body: Buffer, contentType: string) {
    try {
      let stream:
        ReturnType<typeof this.client.uploader.upload_stream> | undefined;
      const upload = new Promise<void>((resolve, reject) => {
        stream = this.client.uploader.upload_stream(
          {
            public_id: key,
            resource_type: "raw",
            type: "authenticated",
            overwrite: false,
            unique_filename: false,
            context: { content_type: contentType },
          },
          (error) => (error ? reject(error) : resolve()),
        );
        stream.end(body);
      });
      await bounded(upload, this.timeoutMs, () => stream?.destroy());
    } catch {
      throw new StorageUnavailableError("Attachment upload failed.");
    }
  }

  async get(key: string): Promise<Readable> {
    try {
      const url = this.client.utils.private_download_url(key, "", {
        resource_type: "raw",
        type: "authenticated",
        expires_at: Math.floor(Date.now() / 1000) + 60,
      });
      const controller = new AbortController();
      const download = this.fetcher(url, { signal: controller.signal });
      const response = await bounded(download, this.timeoutMs, () =>
        controller.abort(),
      );
      if (response.status === 404) throw new StorageObjectMissingError();
      if (!response.ok || !response.body)
        throw new StorageUnavailableError("Attachment download failed.");
      return Readable.fromWeb(
        response.body as unknown as import("node:stream/web").ReadableStream,
      );
    } catch (error) {
      if (
        error instanceof StorageObjectMissingError ||
        error instanceof StorageUnavailableError
      )
        throw error;
      throw new StorageUnavailableError("Attachment download failed.");
    }
  }

  async delete(key: string) {
    try {
      await bounded(
        this.client.uploader.destroy(key, {
          resource_type: "raw",
          type: "authenticated",
          invalidate: true,
        }),
        this.timeoutMs,
      );
    } catch {
      throw new StorageUnavailableError("Attachment cleanup failed.");
    }
  }
}

class DisabledAttachmentStorage implements AttachmentStorage {
  private unavailable(): never {
    throw new StorageUnavailableError(
      "Private attachment storage is not configured.",
    );
  }
  async put(): Promise<void> {
    this.unavailable();
  }
  async get(): Promise<Readable> {
    return this.unavailable();
  }
  async delete(): Promise<void> {
    this.unavailable();
  }
}

export class MemoryAttachmentStorage implements AttachmentStorage {
  readonly objects = new Map<string, Buffer>();
  async put(key: string, body: Buffer) {
    this.objects.set(key, Buffer.from(body));
  }
  async get(key: string) {
    const body = this.objects.get(key);
    if (!body) throw new StorageObjectMissingError();
    return Readable.from(body);
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}

export function createAttachmentStorage(
  environment: Environment,
): AttachmentStorage {
  if (environment.ATTACHMENT_STORAGE_PROVIDER === "cloudinary")
    return new CloudinaryAttachmentStorage(
      environment.CLOUDINARY_CLOUD_NAME!,
      environment.CLOUDINARY_API_KEY!,
      environment.CLOUDINARY_API_SECRET!,
    );
  return new DisabledAttachmentStorage();
}
