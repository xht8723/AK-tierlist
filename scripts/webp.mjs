export function completeWebp(image) {
  if (image.length < 20 || image.toString('ascii', 0, 4) !== 'RIFF' ||
      image.toString('ascii', 8, 12) !== 'WEBP') return null;

  const size = image.readUInt32LE(4);
  if (size !== 0 && size !== image.length - 8) return null;

  let offset = 12;
  let hasImage = false;
  while (offset + 8 <= image.length) {
    const kind = image.toString('ascii', offset, offset + 4);
    const length = image.readUInt32LE(offset + 4);
    offset += 8 + length + (length % 2);
    if (offset > image.length) return null;
    if (length && (kind === 'VP8 ' || kind === 'VP8L')) hasImage = true;
  }
  // A non-seekable FFmpeg output can append the size it meant to write at byte 4.
  const hasSizeTrailer = size === 0 && image.length - offset === 4 && image.readUInt32LE(offset) === offset - 8;
  if (!hasImage || (offset !== image.length && !hasSizeTrailer)) return null;
  if (size !== 0) return image;

  const complete = Buffer.from(image.subarray(0, offset));
  complete.writeUInt32LE(complete.length - 8, 4);
  return complete;
}
