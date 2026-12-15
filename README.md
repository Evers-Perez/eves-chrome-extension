<p align="center">
  <img src="public/logo.png" alt="Eves" width="96" height="96">
</p>

# eves-chrome-extension

A browser agent for local AI. It opens in Chrome's side panel, talks to an
LLM server you run yourself, and can read and (with your permission) act on
the pages you have open.

It is comparable to the browser extensions that commercial AI assistants ship,
but it points at your own OpenAI-compatible server instead: Ollama, LM Studio,
llama.cpp, vLLM or anything else that serves `/v1/chat/completions`.

Part of the Eves tooling family. MIT licensed.

> **Status:** early development. See the [roadmap](docs/ROADMAP.md) for what
> exists and what is planned.

## Screenshots

![The side panel next to a shop page, answering which rock is cheapest with a table read from the page](docs/screenshots/1-browse.png)

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/1-browse-dark.png" alt="The same answer in dark mode, forest green with cream text">
      <p align="center">Dark mode follows your system setting.</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/2-approval.png" alt="Eves has filled in a contact form and asks before clicking Send message">
      <p align="center">Sending, buying and deleting always ask first.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/3-welcome.png" alt="The welcome page, which found LM Studio on this computer and offers its models">
      <p align="center">The welcome page finds the server on your computer.</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/4-shortcuts.png" alt="Settings for a shortcut that runs on weekday mornings">
      <p align="center">Shortcuts can run on a schedule.</p>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="docs/screenshots/5-skills.png" alt="A PDF invoice attached to a message that uses the table skill, the answer as a table, and the / menu listing skills">
      <p align="center">Attach files, and use skills from the same <code>/</code> menu as shortcuts.</p>
    </td>
  </tr>
</table>

The screenshots come from scripted runs against a mock model server
(`npm run store:screenshots`), so they stay in step with the interface.

## What it does

- Chat with your local model in the side panel, with streaming and visible
  thinking.
- Ask about the page you are on: the page's text goes with your question.
- **Attach files** with the paperclip, by dropping them on the panel or by
  pasting: images, PDFs, and text files such as Markdown, CSV, JSON or code.
  Text and PDFs are read in the browser; images go only to models that accept
  them. Each file shows roughly how much of the context it takes, and long
  files are cut to fit. In browse mode the model can upload an attached file
  to a form on the page, with your approval.
- **Browse mode:** give it a task and the model works through it in your tab:
  it reads the page as a labelled outline, finds elements, reads text, takes
  screenshots (for models that accept images), navigates and opens tabs, in a
  tab group named Eves. Runs continue if you close the panel.
- It can also act: click, type, press keys, scroll, hover, drag and fill
  forms, with real input events.
- **Permissions:** every site is allow, ask or block. On "ask" sites (the
  default) you approve each action, for this task, or always. Purchases,
  deletions, sending and entering passwords are confirmed even on allowed
  sites. Banking, payment and account security sites are blocked unless you
  allow them. Optionally, the model proposes a plan for you to approve first.
  An **Ask / Auto** switch in the panel lets a task run without asking on
  sites you haven't set; blocked sites and risky-action confirmations still
  apply.
- A frame and a Stop button on the page show when the agent is working there.
- Debugging and more: reads console messages and network requests, resizes
  the window, uploads files (written by the model, downloaded, or a
  screenshot), records its work as a GIF in your Downloads folder, and runs
  several actions in one step. Running JavaScript in pages is available but
  off until you turn it on.
- **Workflows:** conversations are kept in a history. Save any prompt as a
  shortcut and run it with `/name`, or show Eves a task once by recording
  your own clicks and typing, and save that. Shortcuts can run on a schedule
  (daily, on chosen days, or every few hours) in background tabs; you get a
  notification when one needs approval or is done.
- **Saved files:** keep files in the browser to use again: a resume, a style
  guide, a price list. Type `@` to send one with a message, or pin it so the
  model sees its name and description in every conversation and reads it when
  it is relevant. In browse mode the model can upload a saved file to a page,
  with your approval.
- **Skills:** save instructions for tasks you do often (how to fill in your
  expense form, the tone you write in) with optional reference files. Type
  `/` to pick one, in the same menu as shortcuts, or let the model load one
  by itself when it fits: it sees only names and descriptions until then.
  Import and export skills as a folder or zip with a `SKILL.md`, so skills
  written for other agents work too. Skills are instructions only; Eves never
  runs scripts that come with them.
- **Bridge for other apps:** turn it on and AI apps on your computer that
  speak MCP can use Eves's browser tools, under the same permissions. See
  [the bridge](docs/bridge.md).
- Works with models that lack tool calling, by describing the tools in the
  prompt.
- Light and dark themes: follows your system by default, or pick one in the
  settings.

See the [roadmap](docs/ROADMAP.md) for how it was built, phase by phase.

## Requirements

- Chrome 120 or newer.
- An OpenAI-compatible LLM server. The default is Ollama at
  `http://localhost:11434`. See [server setup](docs/servers/README.md) and the
  [models that were tested](docs/compatibility.md).

## Install

Until the first store release, install from a build:

1. Download the zip from the latest
   [release](../../releases) and unzip it, or build it yourself with
   `npm install && npm run build` (the output is in `.output/chrome-mv3`).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the unzipped folder.
4. A welcome page opens. It looks for a model server on your computer,
   connects to it and helps you choose a model. Then click the Eves icon in
   the toolbar to open the side panel.

The [setup guides](docs/servers/README.md) cover each server, and the
[compatibility table](docs/compatibility.md) lists models that were tested.

## Privacy

Your chats, the pages you share and your API key go only to the server you
configure. The extension has no analytics and talks to no other service. See
the [privacy policy](PRIVACY.md) for what is stored and why each permission is
needed.

## License

[MIT](LICENSE)
