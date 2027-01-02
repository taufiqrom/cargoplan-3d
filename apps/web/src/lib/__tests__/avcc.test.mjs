import assert from "node:assert/strict";
import test from "node:test";
import { annexBChunkToAvcc } from "../h264-avcc.ts";

test("converts Annex B keyframe with SPS/PPS/IDR into AVCC + avcC", () => {
  // Start code 4 + SPS (type 7) + start code 4 + PPS (type 8) + start code 3 + IDR (type 5)
  const sample = new Uint8Array([
    0, 0, 0, 1, 0x67, 0x42, 0xc0, 0x1f, 0xda,
    0, 0, 0, 1, 0x68, 0xce, 0x3c, 0x80,
    0, 0, 1, 0x65, 0x88, 0x84,
  ]);

  const { avcc, avcC } = annexBChunkToAvcc(sample);

  assert.ok(avcC, "avcC record must be built from SPS/PPS");
  assert.equal(avcC[0], 1); // configurationVersion
  assert.equal(avcC[1], 0x42); // profile
  assert.equal(avcC[2], 0xc0); // compat
  assert.equal(avcC[3], 0x1f); // level
  assert.equal(avcC[4], 0xff); // lengthSizeMinusOne = 3 (4 bytes)
  assert.equal(avcC[5], 0xe1); // 1 SPS
  assert.equal((avcC[6] << 8) | avcC[7], 5); // SPS len = 5
  assert.equal(avcC[13], 1); // 1 PPS
  assert.equal((avcC[14] << 8) | avcC[15], 4); // PPS len = 4
  assert.equal(avcC.length, 11 + 5 + 4);

  // AVCC payload should only contain length-prefixed IDR NAL (3 bytes payload)
  assert.deepEqual(Array.from(avcc), [0, 0, 0, 3, 0x65, 0x88, 0x84]);
});

test("converts Annex B delta frame without SPS/PPS", () => {
  const delta = new Uint8Array([0, 0, 0, 1, 0x41, 0x9a, 0x22, 0x11]);
  const { avcc, avcC } = annexBChunkToAvcc(delta);
  assert.equal(avcC, null);
  assert.deepEqual(Array.from(avcc), [0, 0, 0, 4, 0x41, 0x9a, 0x22, 0x11]);
});
