import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { startBridge } from '../bridge/connection.ts';
import { BridgeSession } from '../bridge/session.ts';
import { resolveApproval, stopAgentRun } from '../browser/agent-runner.ts';
import { broadcast, listenForChatPorts } from '../browser/chat-port.ts';
import { listenForPageStop } from '../browser/indicator.ts';
import { ensureServerOriginRule } from '../browser/server-origin.ts';
import { listenForPanelOpen } from '../browser/side-panel.ts';
import { BRIDGE_OWNER, forgetClaim } from '../browser/tab-claims.ts';
import { forgetTab, replaceTab } from '../storage/tab-sessions.ts';
import { loadSettings, watchSettings } from '../storage/settings.ts';
import { listenForDemos } from '../workflows/demo-recorder.ts';
import { listenForNotifications } from '../workflows/notify.ts';
import { seedStarterSkills } from '../storage/skills.ts';
import { startScheduler } from '../workflows/scheduler.ts';

export default defineBackground(() => {
  // First install: walk the user through connecting a server.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    // Example skills, once: on install, and on the update that adds skills.
    if (reason === 'install' || reason === 'update') void seedStarterSkills();
    if (reason === 'install') {
      void browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
    }
  });

  // Clicking the toolbar icon opens the side panel for that tab, with its
  // own conversation. A tab's conversation goes when the tab does (it stays
  // in the history).
  listenForPanelOpen();
  browser.tabs.onRemoved.addListener((tabId) => {
    forgetClaim(tabId);
    void forgetTab(tabId);
  });
  browser.tabs.onReplaced.addListener((added, removed) => {
    void replaceTab(added, removed);
  });

  // Keep the Origin-stripping rule pointed at the configured server.
  void loadSettings().then((s) => ensureServerOriginRule(s.server.baseUrl));
  watchSettings((s) => {
    void ensureServerOriginRule(s.server.baseUrl);
  });

  listenForChatPorts();
  // Other apps on this computer, through the MCP bridge (off by default).
  const bridge = new BridgeSession();
  startBridge(bridge);
  // The Stop button on a page stops the task working there, and only that.
  listenForPageStop((owner) => {
    if (owner === BRIDGE_OWNER) bridge.stop();
    else stopAgentRun(owner);
  });
  listenForNotifications(resolveApproval);
  startScheduler(broadcast);
  listenForDemos();
});
