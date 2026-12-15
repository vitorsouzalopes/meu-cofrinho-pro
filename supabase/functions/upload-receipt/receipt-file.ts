export const maxReceiptBytes = 5 * 1024 * 1024;

export function getReceiptFormat(bytes: Uint8Array) {
  const startsWith = (...signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);

  if (bytes.length < 12 || bytes.length > maxReceiptBytes) return null;

  if (startsWith(0xff, 0xd8, 0xff) && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9) {
    return { extension: "jpg", contentType: "image/jpeg" };
  }
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
      && new TextDecoder().decode(bytes.subarray(12, 16)) === "IHDR") {
    return { extension: "png", contentType: "image/png" };
  }
  if (startsWith(0x25, 0x50, 0x44, 0x46, 0x2d)
      && new TextDecoder().decode(bytes.subarray(-1024)).trimEnd().endsWith("%%EOF")) {
    return { extension: "pdf", contentType: "application/pdf" };
  }
  return null;
}

export async function readReceiptBody(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxReceiptBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
