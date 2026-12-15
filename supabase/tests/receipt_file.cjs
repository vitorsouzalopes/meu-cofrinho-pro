const assert = require("node:assert/strict");
const test = require("node:test");

const helpers = import("../functions/upload-receipt/receipt-file.ts");

test("receipt formats are determined from bytes", async () => {
  const { getReceiptFormat } = await helpers;
  const encode = value => new TextEncoder().encode(value);
  const jpeg = Uint8Array.of(255, 216, 255, 224, 0, 6, 74, 70, 73, 70, 255, 217);
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82);
  assert.equal(getReceiptFormat(jpeg)?.contentType, "image/jpeg");
  assert.equal(getReceiptFormat(png)?.contentType, "image/png");
  assert.equal(getReceiptFormat(encode("%PDF-1.7\nfixture\n%%EOF\n"))?.contentType, "application/pdf");
  assert.equal(getReceiptFormat(encode("not an image or PDF")), null);
  assert.equal(getReceiptFormat(encode("%PDF-1.7\nmissing end marker")), null);
  assert.equal(getReceiptFormat(Uint8Array.of(255, 216, 255)), null);
});

test("receipt body rejects streams over 5 MiB", async () => {
  const { readReceiptBody, maxReceiptBytes } = await helpers;
  let cancelled = false;
  const oversized = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(maxReceiptBytes));
      controller.enqueue(Uint8Array.of(1));
    },
    cancel() { cancelled = true; },
  });

  assert.equal(await readReceiptBody(oversized), null);
  assert.equal(cancelled, true);
  const small = new Blob([Uint8Array.of(1, 2, 3)]).stream();
  assert.deepEqual(await readReceiptBody(small), Uint8Array.of(1, 2, 3));
});
