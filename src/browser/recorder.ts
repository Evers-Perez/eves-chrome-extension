// Records the agent's run as an animated GIF: while recording, a frame of the
// agent's tab is taken after each step, captioned with the step. Frames are
// kept as small JPEGs and only decoded when the GIF is written.
import { browser } from 'wxt/browser';
import { encodeGif } from '../lib/gif.ts';
import { ToolError } from '../tools/types.ts';
import { captureBitmap } from './capture.ts';

const WIDTH = 640;
const MAX_FRAMES = 60;
const CAPTION_HEIGHT = 28;

interface Frame {
  jpeg: Blob;
  time: number;
}

export interface SavedRecording {
  filename: string;
  frames: number;
  bytes: number;
}

function timestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export class GifRecorder {
  private frames: Frame[] = [];
  private size: { width: number; height: number } | null = null;
  recording = false;

  get frameCount(): number {
    return this.frames.length;
  }

  start(): void {
    this.frames = [];
    this.size = null;
    this.recording = true;
  }

  /** Adds a frame of the tab, with a caption bar. Failures skip the frame. */
  async capture(tabId: number, caption: string): Promise<void> {
    if (!this.recording || this.frames.length >= MAX_FRAMES) return;
    try {
      const bitmap = await captureBitmap(tabId);
      this.size ??= {
        width: WIDTH,
        height: Math.round((bitmap.height * WIDTH) / bitmap.width) + CAPTION_HEIGHT,
      };
      const { width, height } = this.size;
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0, width, height - CAPTION_HEIGHT);
      bitmap.close();
      ctx.fillStyle = '#1e1b3a';
      ctx.fillRect(0, height - CAPTION_HEIGHT, width, CAPTION_HEIGHT);
      ctx.fillStyle = '#ffffff';
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(caption.slice(0, 90), 10, height - CAPTION_HEIGHT / 2, width - 20);
      const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
      this.frames.push({ jpeg, time: Date.now() });
    } catch {
      // A frame can fail (tab closed, capture rate limit); the GIF goes on.
    }
  }

  /** Stops recording and saves the GIF to the Downloads folder. */
  async stop(): Promise<SavedRecording | null> {
    this.recording = false;
    const frames = this.frames;
    const size = this.size;
    this.frames = [];
    if (frames.length === 0 || !size) return null;

    const canvas = new OffscreenCanvas(size.width, size.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new ToolError('Could not draw the recording.');
    const gif = await encodeGif(size.width, size.height, frames.length, async (i) => {
      const frame = frames[i];
      if (!frame) throw new Error('missing frame');
      const bitmap = await createImageBitmap(frame.jpeg);
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const next = frames[i + 1];
      const delayMs = next ? Math.min(Math.max(next.time - frame.time, 500), 2000) : 2500;
      return { rgba: ctx.getImageData(0, 0, size.width, size.height).data, delayMs };
    });
    const filename = `Eves/eves-recording-${timestamp(new Date())}.gif`;
    try {
      await browser.downloads.download({
        url: `data:image/gif;base64,${toBase64(gif)}`,
        filename,
        conflictAction: 'uniquify',
        saveAs: false,
      });
    } catch (err) {
      throw new ToolError(
        `Could not save the recording: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return { filename, frames: frames.length, bytes: gif.length };
  }
}
