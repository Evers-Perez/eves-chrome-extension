import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { listenForChatPorts } from '../browser/chat-port.ts';
import { ensureServerOriginRule } from '../browser/server-origin.ts';
import { loadSettings, watchSettings } from '../storage/settings.ts';

export default defineBackground(() => {
  // Clicking the toolbar icon opens the side panel.
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

  // Keep the Origin-stripping rule pointed at the configured server.
  void loadSettings().then((s) => ensureServerOriginRule(s.server.baseUrl));
  watchSettings((s) => {
    void ensureServerOriginRule(s.server.baseUrl);
  });

  listenForChatPorts();
});
