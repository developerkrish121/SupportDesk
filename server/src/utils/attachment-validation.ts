import path from "node:path";
import { HttpError } from "./http.js";

const types: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".txt": "text/plain",
};

export type ValidatedUpload = {
  buffer: Buffer;
  filename: string;
  contentType: string;
  size: number;
};

export function validateUpload(file: Express.Multer.File): ValidatedUpload {
  const filename = file.originalname.normalize("NFC").trim();
  if (
    !filename ||
    filename.length > 180 ||
    path.basename(filename) !== filename ||
    containsControl(filename) ||
    filename === "." ||
    filename === ".."
  )
    throw new HttpError(
      400,
      "INVALID_ATTACHMENT",
      "Attachment filename is unsafe.",
    );
  if (!file.buffer.length)
    throw new HttpError(
      400,
      "INVALID_ATTACHMENT",
      "Attachments cannot be empty.",
    );
  const extension = path.extname(filename).toLowerCase();
  const contentType = types[extension];
  if (!contentType)
    throw new HttpError(
      400,
      "INVALID_ATTACHMENT",
      "Attachment type is not supported.",
    );
  if (
    file.mimetype !== contentType &&
    !(contentType === "image/jpeg" && file.mimetype === "image/jpg")
  )
    throw new HttpError(
      400,
      "INVALID_ATTACHMENT",
      "Attachment type does not match its filename.",
    );

  const bytes = file.buffer;
  const valid =
    contentType === "application/pdf"
      ? bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))
      : contentType === "image/png"
        ? bytes
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : contentType === "image/jpeg"
          ? bytes.length >= 4 &&
            bytes[0] === 0xff &&
            bytes[1] === 0xd8 &&
            bytes.at(-2) === 0xff &&
            bytes.at(-1) === 0xd9
          : validText(bytes);
  if (!valid)
    throw new HttpError(
      400,
      "INVALID_ATTACHMENT",
      "Attachment content is invalid for its type.",
    );
  return { buffer: bytes, filename, contentType, size: bytes.length };
}

function validText(value: Buffer): boolean {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(value);
    return !Array.from(text).some((character) => {
      const code = character.charCodeAt(0);
      return (
        code === 0 || (code < 32 && code !== 9 && code !== 10 && code !== 13)
      );
    });
  } catch {
    return false;
  }
}

function containsControl(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}
