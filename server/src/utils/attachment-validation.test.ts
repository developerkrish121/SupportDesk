import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateUpload } from "./attachment-validation.js";

function file(name: string, type: string, buffer: Buffer) {
  return { originalname: name, mimetype: type, buffer } as Express.Multer.File;
}

describe("attachment validation", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const cases = [
    ["report.pdf", "application/pdf", Buffer.from("%PDF-1.7\n")],
    [
      "image.png",
      "image/png",
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
    ],
    ["photo.jpg", "image/jpeg", jpeg],
    ["photo.jpeg", "image/jpeg", jpeg],
    ["notes.txt", "text/plain", Buffer.from("Safe UTF-8 text ✓")],
  ] as const;

  for (const [name, type, body] of cases)
    it(`accepts ${name}`, () =>
      assert.equal(validateUpload(file(name, type, body)).contentType, type));

  it("rejects unsupported, empty, spoofed, binary text, and unsafe files", () => {
    for (const value of [
      file("script.svg", "image/svg+xml", Buffer.from("<svg/>")),
      file("empty.txt", "text/plain", Buffer.alloc(0)),
      file("fake.pdf", "application/pdf", Buffer.from("not pdf")),
      file(
        "fake.png",
        "image/jpeg",
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      ),
      file("binary.txt", "text/plain", Buffer.from([0, 1, 2])),
      file("../secret.txt", "text/plain", Buffer.from("no")),
      file("bad\r\nname.txt", "text/plain", Buffer.from("no")),
    ])
      assert.throws(() => validateUpload(value));
  });
});
