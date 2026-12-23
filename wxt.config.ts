import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // Explicit imports keep every file readable on its own.
  imports: false,
  manifest: {
    name: 'Eves',
    short_name: 'Eves',
    description:
      'A browser agent for models you run in Ollama, LM Studio or similar. Chat, ask about a page, or give Eves permission to act on it.',
    minimum_chrome_version: '120',
    permissions: [
      'storage',
      'alarms',
      'notifications',
      'debugger',
      'downloads',
      'nativeMessaging',
      'unlimitedStorage',
      'sidePanel',
      'scripting',
      'tabGroups',
      'declarativeNetRequestWithHostAccess',
    ],
    // All sites: the LLM server can be at any address, and later phases read
    // and act on pages the user opens.
    host_permissions: ['<all_urls>'],
    action: {
      default_title: 'Open Eves',
    },
  },
});
