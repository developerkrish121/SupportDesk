import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Environment } from "../config/env.js";

export class StorageUnavailableError extends Error {}
export class StorageObjectMissingError extends Error {}

export interface AttachmentStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
}

export function opaqueStorageKey(): string {
  return randomBytes(32).toString("hex");
}

export class R2AttachmentStorage implements AttachmentStorage {
  private readonly client: S3Client;

  constructor(
    accountId: string,
    accessKeyId: string,
    secretAccessKey: string,
    private readonly bucket: string,
  ) {
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  async put(key: string, body: Buffer, contentType: string) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async get(key: string): Promise<Readable> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!result.Body) throw new StorageObjectMissingError();
      return result.Body as Readable;
    } catch (error) {
      if (
        error instanceof NoSuchKey ||
        (error as { name?: string }).name === "NoSuchKey"
      )
        throw new StorageObjectMissingError();
      throw error;
    }
  }

  async delete(key: string) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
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
  if (environment.ATTACHMENT_STORAGE_PROVIDER === "r2")
    return new R2AttachmentStorage(
      environment.R2_ACCOUNT_ID!,
      environment.R2_ACCESS_KEY_ID!,
      environment.R2_SECRET_ACCESS_KEY!,
      environment.R2_BUCKET_NAME!,
    );
  return new DisabledAttachmentStorage();
}
