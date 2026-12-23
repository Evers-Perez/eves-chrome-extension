// What a step is called wherever a person reads it: the step list in the side
// panel and the captions of a recorded GIF.

const TOOL_LABELS: Record<string, string> = {
  propose_plan: 'Propose a plan',
  read_page: 'Read the page',
  find: 'Find',
  get_page_text: 'Read the text',
  screenshot: 'Take a screenshot',
  zoom: 'Zoom in',
  click: 'Click',
  type: 'Type',
  form_input: 'Set field',
  key: 'Press',
  scroll: 'Scroll',
  hover: 'Hover',
  drag: 'Drag',
  javascript: 'Run script',
  resize_window: 'Resize the window',
  upload_file: 'Upload',
  load_skill: 'Use skill',
  read_saved_file: 'Read saved file',
  gif_recording: 'Record a GIF',
  batch: 'Several actions',
  read_console_messages: 'Read the console',
  read_network_requests: 'Read network requests',
  navigate: 'Go to',
  tabs_context: 'List tabs',
  tabs_create: 'Open a tab',
  switch_tab: 'Switch tab',
};

/** What the step is about. Never a ref: only the model knows what one points at. */
function detailOf(name: string, args: Record<string, unknown>): string {
  if (typeof args.query === 'string') return `“${args.query}”`;
  // An upload can take its file from an address, but the step is about the file.
  if (typeof args.url === 'string' && name !== 'upload_file') return args.url;
  if (typeof args.keys === 'string') return args.keys;
  if (typeof args.direction === 'string') return args.direction;
  return '';
}

/** The title of a step, from the tool's name and the arguments the model gave. */
export function stepTitle(name: string, args: Record<string, unknown>): string {
  if (name === 'navigate' && (args.url === 'back' || args.url === 'forward')) {
    return `Go ${args.url}`;
  }
  const label = TOOL_LABELS[name] ?? name;
  const detail = detailOf(name, args);
  return detail ? `${label} ${detail}` : label;
}
