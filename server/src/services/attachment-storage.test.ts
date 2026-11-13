import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type { v2 as Cloudinary } from "cloudinary";
import {
  CloudinaryAttachmentStorage,
  StorageObjectMissingError,
  StorageUnavailableError,
} from "./attachment-storage.js";

function fakeCloudinary(
  options: {
    uploadError?: Error;
    deleteError?: Error;
  } = {},
) {
  const state: { upload?: Record<string, unknown>; deleted?: string } = {};
  const client = {
    config() {},
    uploader: {
      upload_stream(
        upload: Record<string, unknown>,
        callback: (error?: Error) => void,
      ) {
        state.upload = upload;
        const stream = new PassThrough();
        stream.on("finish", () => callback(options.uploadError));
        return stream;
      },
      async destroy(key: string) {
        if (options.deleteError) throw options.deleteError;
        state.deleted = key;
        return { result: "ok" };
      },
    },
    utils: {
      private_download_url() {
        return "https://example.invalid/signed";
      },
    },
  } as unknown as typeof Cloudinary;
  return { client, state };
}

async function body(stream: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

describe("Cloudinary attachment storage", () => {
  it("uploads authenticated raw bytes, downloads privately, and deletes", async () => {
    const { client, state } = fakeCloudinary();
    const fetcher = async () =>
      new Response(Buffer.from("private content"), { status: 200 });
    const storage = new CloudinaryAttachmentStorage(
      "cloud",
      "key",
      "secret",
      fetcher as typeof fetch,
      client,
    );
    await storage.put("opaque", Buffer.from("private content"), "text/plain");
    assert.equal(state.upload?.public_id, "opaque");
    assert.equal(state.upload?.resource_type, "raw");
    assert.equal(state.upload?.type, "authenticated");
    assert.equal(
      (await body(await storage.get("opaque"))).toString(),
      "private content",
    );
    await storage.delete("opaque");
    assert.equal(state.deleted, "opaque");
  });

  it("maps missing objects and provider failures to safe storage errors", async () => {
    const missing = new CloudinaryAttachmentStorage(
      "cloud",
      "key",
      "secret",
      (async () => new Response(null, { status: 404 })) as typeof fetch,
      fakeCloudinary().client,
    );
    await assert.rejects(missing.get("missing"), StorageObjectMissingError);

    const failed = fakeCloudinary({
      uploadError: new Error("provider detail"),
      deleteError: new Error("provider detail"),
    });
    const unavailable = new CloudinaryAttachmentStorage(
      "cloud",
      "key",
      "secret",
      (async () => new Response(null, { status: 503 })) as typeof fetch,
      failed.client,
    );
    await assert.rejects(
      unavailable.put("opaque", Buffer.from("x"), "text/plain"),
      StorageUnavailableError,
    );
    await assert.rejects(unavailable.get("opaque"), StorageUnavailableError);
    await assert.rejects(unavailable.delete("opaque"), StorageUnavailableError);
  });
});
