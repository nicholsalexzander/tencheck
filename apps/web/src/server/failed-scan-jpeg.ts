/**
 * Drop JPEG APPn metadata (EXIF/GPS, XMP, ICC, IPTC, …) while keeping
 * APP0/JFIF and Adobe APP14 so the entropy-coded image still decodes.
 * Non-JPEG buffers are returned unchanged.
 */
export function stripJpegMetadata(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  let sawSos = false;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) {
      parts.push(buf.subarray(i));
      break;
    }
    while (i + 1 < buf.length && buf[i + 1] === 0xff) i += 1;
    if (i + 1 >= buf.length) {
      parts.push(buf.subarray(i));
      break;
    }
    const marker = buf[i + 1]!;
    if (marker === 0xd9) {
      parts.push(buf.subarray(i, i + 2));
      break;
    }
    if (marker === 0xda) {
      parts.push(buf.subarray(i));
      sawSos = true;
      break;
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(buf.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 3 >= buf.length) {
      parts.push(buf.subarray(i));
      break;
    }
    const seglen = buf.readUInt16BE(i + 2);
    if (seglen < 2 || i + 2 + seglen > buf.length) {
      parts.push(buf.subarray(i));
      break;
    }
    const isAppn = marker >= 0xe0 && marker <= 0xef;
    const keepAppn = marker === 0xe0 || marker === 0xee;
    if (!isAppn || keepAppn) parts.push(buf.subarray(i, i + 2 + seglen));
    i += 2 + seglen;
  }
  if (!sawSos) return buf;
  return Buffer.concat(parts);
}
