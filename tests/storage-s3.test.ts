import test from "node:test";
import assert from "node:assert/strict";
import { detectMimeFromBuffer, sanitizeStoragePath, signS3Request } from "../src/lib/storage";

test("detectMimeFromBuffer identifies JPEG, PNG, WEBP, PDF and rejects spoofed buffers", () => {
  assert.equal(detectMimeFromBuffer(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(
    detectMimeFromBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    "image/png",
  );
  assert.equal(
    detectMimeFromBuffer(Buffer.from("RIFF1234WEBP", "ascii")),
    "image/webp",
  );
  assert.equal(detectMimeFromBuffer(Buffer.from("%PDF-1.7\n", "ascii")), "application/pdf");
  assert.equal(detectMimeFromBuffer(Buffer.from("<script>alert(1)</script>", "ascii")), null);
});

test("sanitizeStoragePath strips directory traversal segments", () => {
  assert.equal(sanitizeStoragePath("../../etc/passwd"), "etc/passwd");
  assert.equal(sanitizeStoragePath("leads\\abc\\doc.jpg"), "leads/abc/doc.jpg");
  assert.throws(() => sanitizeStoragePath("../../"), /inválida/i);
});

test("signS3Request produces valid AWS4-HMAC-SHA256 headers for path-style (R2/MinIO) and virtual-host S3", () => {
  const fixedNow = new Date("2026-12-29T12:00:00.000Z");
  const pathStyle = signS3Request({
    method: "PUT",
    key: "leads/abc/dni.jpg",
    body: Buffer.from("hello"),
    contentType: "image/jpeg",
    now: fixedNow,
    config: {
      endpoint: "https://account123.r2.cloudflarestorage.com",
      bucket: "fintech-docs",
      region: "auto",
      accessKeyId: "AKIA_TEST",
      secretAccessKey: "SECRET_TEST",
      forcePathStyle: true,
    },
  });

  assert.equal(pathStyle.url, "https://account123.r2.cloudflarestorage.com/fintech-docs/leads/abc/dni.jpg");
  assert.equal(pathStyle.headers["x-amz-date"], "20261229T120000Z");
  assert.match(
    pathStyle.headers.Authorization!,
    /^AWS4-HMAC-SHA256 Credential=AKIA_TEST\/20261229\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[a-f0-9]{64}$/,
  );

  const virtualHost = signS3Request({
    method: "GET",
    key: "leads/abc/dni.jpg",
    now: fixedNow,
    config: {
      endpoint: "https://s3.us-east-1.amazonaws.com",
      bucket: "fintech-docs",
      region: "us-east-1",
      accessKeyId: "AKIA_TEST",
      secretAccessKey: "SECRET_TEST",
      forcePathStyle: false,
    },
  });

  assert.equal(virtualHost.url, "https://fintech-docs.s3.us-east-1.amazonaws.com/leads/abc/dni.jpg");
  assert.ok(virtualHost.headers.Authorization?.startsWith("AWS4-HMAC-SHA256 "));
});
