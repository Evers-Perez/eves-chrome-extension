import { formatSize } from './upload.ts';
import { defineTool, ToolError } from './types.ts';

export const gifRecording = defineTool<{ action: 'start' | 'stop' }>({
  name: 'gif_recording',
  description:
    'Record your work as an animated GIF. "start" begins recording (a frame is taken after each step); "stop" saves the GIF to the user\'s Downloads folder. Use it when the user asks for a recording.',
  parameters: {
    type: 'object',
    properties: { action: { type: 'string', enum: ['start', 'stop'] } },
    required: ['action'],
  },
  readOnly: true,
  async run(args, ctx) {
    const recorder = ctx.recorder;
    if (!recorder) throw new ToolError('Recording is not available.');
    // Models can send anything; check the value at run time.
    const action: unknown = args.action;
    if (action === 'start') {
      if (recorder.recording) return { text: 'Already recording.', summary: 'already recording' };
      recorder.start();
      await recorder.capture(ctx.tabs.currentTabId, 'Start');
      return {
        text: 'Recording. A frame is taken after each step; call gif_recording with "stop" to save.',
        summary: 'started',
      };
    }
    if (action !== 'stop') throw new ToolError('"action" must be "start" or "stop".');
    {
      if (!recorder.recording) throw new ToolError('Not recording; call with "start" first.');
      await recorder.capture(ctx.tabs.currentTabId, 'Done');
      const saved = await recorder.stop();
      if (!saved) return { text: 'Nothing was recorded.', summary: 'nothing recorded' };
      return {
        text: `Saved ${saved.filename} (${String(saved.frames)} frames, ${formatSize(saved.bytes)}) to the Downloads folder.`,
        summary: saved.filename,
      };
    }
  },
});
