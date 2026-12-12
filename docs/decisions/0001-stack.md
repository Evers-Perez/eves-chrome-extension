# 1. WXT, React and TypeScript

- Status: accepted
- Date: 2026-12-12

## Context

The extension has a background service worker, a side panel, an options page
and content scripts, plus a growing set of tools and an agent loop. The two
options considered were WXT with React and TypeScript, or plain JavaScript
bundled with esbuild.

## Decision

Use WXT 0.21 with React and TypeScript.

## Consequences

- Types catch mistakes across the message boundaries between the panel, the
  background and content scripts.
- WXT generates the manifest from the entrypoints and reloads the extension
  during development.
- One more framework to keep current; WXT is pre-1.0, so upgrades may need
  changes.
