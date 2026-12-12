import { describe, expect, it } from 'vitest';
import { formatSize, guessMimeType } from '../../../src/tools/upload.ts';

describe('upload helpers', () => {
  it('guesses MIME types from file names', () => {
    expect(guessMimeType('notes.TXT')).toBe('text/plain');
    expect(guessMimeType('data.csv')).toBe('text/csv');
    expect(guessMimeType('photo.jpeg')).toBe('image/jpeg');
    expect(guessMimeType('archive')).toBe('application/octet-stream');
  });

  it('formats sizes', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2 KB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
