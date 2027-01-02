function parseAnnexBNalUnits(data: Uint8Array): Uint8Array[] {
  const nals: Uint8Array[] = [];
  const len = data.length;
  let i = 0;

  const findStartCode = (from: number): { pos: number; size: number } | null => {
    for (let p = from; p + 2 < len; p++) {
      if (data[p] === 0 && data[p + 1] === 0) {
        if (data[p + 2] === 1) return { pos: p, size: 3 };
        if (p + 3 < len && data[p + 2] === 0 && data[p + 3] === 1) {
          return { pos: p, size: 4 };
        }
      }
    }
    return null;
  };

  let cur = findStartCode(i);
  while (cur) {
    const nalStart = cur.pos + cur.size;
    const next = findStartCode(nalStart);
    const nalEnd = next ? next.pos : len;
    if (nalEnd > nalStart) {
      nals.push(data.subarray(nalStart, nalEnd));
    }
    cur = next;
    i = nalEnd;
  }
  return nals;
}

function buildAvcDecoderConfigRecord(sps: Uint8Array, pps: Uint8Array): Uint8Array {
  const out = new Uint8Array(11 + sps.length + pps.length);
  out[0] = 1; // configurationVersion
  out[1] = sps[1] ?? 0x42; // AVCProfileIndication
  out[2] = sps[2] ?? 0x00; // profile_compatibility
  out[3] = sps[3] ?? 0x1e; // AVCLevelIndication
  out[4] = 0xff; // 4-byte NAL length size minus 1 (0b111111_11)
  out[5] = 0xe1; // 1 SPS (0b111_00001)
  out[6] = (sps.length >> 8) & 0xff;
  out[7] = sps.length & 0xff;
  out.set(sps, 8);
  const ppsOffset = 8 + sps.length;
  out[ppsOffset] = 1; // 1 PPS
  out[ppsOffset + 1] = (pps.length >> 8) & 0xff;
  out[ppsOffset + 2] = pps.length & 0xff;
  out.set(pps, ppsOffset + 3);
  return out;
}

/**
 * Converts an Annex B H.264 chunk into length-prefixed AVCC bytes and extracts
 * an AVCDecoderConfigurationRecord (avcC) whenever SPS/PPS NAL units appear.
 * Needed for browsers (such as Firefox) whose VideoEncoder omits meta.decoderConfig.
 */
export function annexBChunkToAvcc(data: Uint8Array): {
  avcc: Uint8Array;
  avcC: Uint8Array | null;
} {
  const nals = parseAnnexBNalUnits(data);
  if (nals.length === 0) {
    return { avcc: data, avcC: null };
  }

  let sps: Uint8Array | null = null;
  let pps: Uint8Array | null = null;
  const payloadNals: Uint8Array[] = [];

  for (const nal of nals) {
    const nalType = nal[0] & 0x1f;
    if (nalType === 7) {
      if (!sps) sps = nal;
    } else if (nalType === 8) {
      if (!pps) pps = nal;
    } else if (nalType !== 9) {
      payloadNals.push(nal);
    }
  }

  const totalSize = payloadNals.reduce((sum, nal) => sum + 4 + nal.length, 0);
  const avcc = new Uint8Array(totalSize);
  let offset = 0;
  for (const nal of payloadNals) {
    const nLen = nal.length;
    avcc[offset] = (nLen >>> 24) & 0xff;
    avcc[offset + 1] = (nLen >>> 16) & 0xff;
    avcc[offset + 2] = (nLen >>> 8) & 0xff;
    avcc[offset + 3] = nLen & 0xff;
    avcc.set(nal, offset + 4);
    offset += 4 + nLen;
  }

  const avcC =
    sps && sps.length >= 4 && pps && pps.length >= 1
      ? buildAvcDecoderConfigRecord(sps, pps)
      : null;

  return { avcc, avcC };
}
