import { screenshot as capture, zoom as captureRegion } from '../browser/capture.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { defineTool, numberArg } from './types.ts';

export const screenshot = defineTool<Record<string, never>>({
  name: 'screenshot',
  description:
    'Take a screenshot of the visible part of the current tab. Use it when layout or images matter; for finding controls, read_page and find are cheaper.',
  parameters: { type: 'object', properties: {} },
  readOnly: true,
  needsVision: true,
  async run(_args, ctx) {
    await authorizeCurrentTab(ctx, 'read', 'screenshot', 'Take a screenshot');
    const shot = await capture(ctx.tabs.currentTabId);
    return {
      text: `Screenshot of the visible area, ${String(shot.width)}x${String(shot.height)} pixels.`,
      image: shot.dataUrl,
      summary: `${String(shot.width)}x${String(shot.height)}`,
    };
  },
});

export const zoom = defineTool<{ x: number; y: number; width: number; height: number }>({
  name: 'zoom',
  description:
    'Take a closer look at part of the screen: a rectangle in the coordinates of the last screenshot, returned enlarged.',
  parameters: {
    type: 'object',
    properties: {
      x: { type: 'number', description: 'Left edge, in screenshot pixels.' },
      y: { type: 'number', description: 'Top edge, in screenshot pixels.' },
      width: { type: 'number' },
      height: { type: 'number' },
    },
    required: ['x', 'y', 'width', 'height'],
  },
  readOnly: true,
  needsVision: true,
  async run(args, ctx) {
    const region = {
      x: numberArg(args, 'x'),
      y: numberArg(args, 'y'),
      width: numberArg(args, 'width'),
      height: numberArg(args, 'height'),
    };
    await authorizeCurrentTab(ctx, 'read', 'zoom', 'Zoom into the screen');
    const shot = await captureRegion(ctx.tabs.currentTabId, region);
    return {
      text: `Zoomed view of ${String(region.width)}x${String(region.height)} at (${String(region.x)}, ${String(region.y)}), enlarged to ${String(shot.width)}x${String(shot.height)}.`,
      image: shot.dataUrl,
      summary: `(${String(region.x)}, ${String(region.y)}) ${String(region.width)}x${String(region.height)}`,
    };
  },
});
