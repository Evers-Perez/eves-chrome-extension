import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // Explicit imports keep every file readable on its own.
  imports: false,
  manifest: {
    name: 'Eves Chrome Extension',
    short_name: 'Eves',
    description: 'A side-panel browser agent for your own local LLM server.',
    minimum_chrome_version: '120',
    permissions: ['storage', 'sidePanel'],
    action: {
      default_title: 'Open Eves',
    },
  },
});
