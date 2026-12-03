import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completeWebp } from './webp.mjs';

function webpHeader(size) {
  const image = Buffer.from('524946460000000057454250565038200300000001020300', 'hex');
  image.writeUInt32LE(size, 4);
  return image;
}

test('normalizes the size left unset by piped encoding before publishing', () => {
  const input = webpHeader(0);
  const complete = completeWebp(input);
  assert.deepEqual(complete, webpHeader(input.length - 8));
  assert.equal(input.readUInt32LE(4), 0);
  assert.equal(completeWebp(complete), complete);
});

test('moves the FFmpeg pipe trailer into the RIFF header and removes the extra bytes', () => {
  const image = webpHeader(0);
  const output = Buffer.concat([image, Buffer.alloc(4)]);
  output.writeUInt32LE(image.length - 8, image.length);
  assert.deepEqual(completeWebp(output), webpHeader(image.length - 8));
  output.writeUInt32LE(image.length - 7, image.length);
  assert.equal(completeWebp(output), null);
});

test('rejects truncated images and mismatched nonzero lengths', () => {
  assert.equal(completeWebp(webpHeader(18)), null);
  assert.equal(completeWebp(webpHeader(0).subarray(0, -1)), null);
  assert.equal(completeWebp(Buffer.from('not a WebP')), null);
});
