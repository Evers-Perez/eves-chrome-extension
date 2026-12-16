<p align="center">
  <img src="public/logo.png" alt="Eves" width="96" height="96">
</p>

# Eves: a local AI browser agent for Chrome

<p>
  <a href="https://chromewebstore.google.com/detail/eves/cgabbkmblnfjjbepnljlkcmhenljcgpe"><img src="https://img.shields.io/chrome-web-store/v/cgabbkmblnfjjbepnljlkcmhenljcgpe?label=Chrome%20Web%20Store" alt="Chrome Web Store version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
</p>

Eves is an open-source Chrome extension that puts an AI agent in Chrome's side
panel, powered by a model you run yourself: **Ollama, LM Studio, llama.cpp,
vLLM** or any OpenAI-compatible server that serves `/v1/chat/completions`. It
chats about the page you are on, and with your permission it can browse,
click, type and fill forms for you. Your chats and pages go to your server and
nowhere else.

It does what browser agents like Claude in Chrome, Gemini in Chrome and
ChatGPT's agent do, but with local models and no cloud account. It is more
than a chat sidebar: Browse mode carries out multi-step tasks across tabs,
asks before risky actions, and can run saved tasks on a schedule.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/eves/cgabbkmblnfjjbepnljlkcmhenljcgpe)**
· [Set up a model server](docs/servers/README.md) · [Tested models](docs/compatibility.md)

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
- **One conversation per tab:** open Eves on a tab and the conversation
  belongs to that tab. Other tabs have their own, or no panel at all, and
  switching back finds it where you left it, even mid-task.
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
  tab group named after your request. Runs continue if you close the panel or move to
  another tab: they don't pull you back to their tab, even for screenshots.
  The group's title says when a task is working, needs you, or is done, and
  you get a notification when one needs your approval or finishes while you
  are elsewhere.
- **Several tasks at once:** start a task in one tab and another in a second
  tab; each runs in its own coloured group, and the Stop button on a page stops
  only the task working there. The panel lists tasks running in other tabs,
  with a button to go to each. Settings limit how many run together (3 by
  default).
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
  Ask the chat to create a skill and it saves it, ready to run with `/name`.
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

1. Add Eves from the
   [Chrome Web Store](https://chromewebstore.google.com/detail/eves/cgabbkmblnfjjbepnljlkcmhenljcgpe).
2. A welcome page opens. It looks for a model server on your computer,
   connects to it and helps you choose a model.
3. Click the Eves icon in the toolbar to open the side panel on the tab you
   are on. Each tab you open it on gets its own conversation.

The [setup guides](docs/servers/README.md) cover each server, and the
[compatibility table](docs/compatibility.md) lists models that were tested.

### From a build

To run a version that is not in the store yet:

1. Download the zip from the latest
   [release](../../releases) and unzip it, or build it yourself with
   `npm install && npm run build` (the output is in `.output/chrome-mv3`).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the unzipped folder.

## FAQ

**Can I use Ollama (or LM Studio) in Chrome's side panel?**
Yes. Install Eves, start your server, and the welcome page finds it. Ollama at
`http://localhost:11434` is the default; LM Studio, llama.cpp and vLLM work
through their OpenAI-compatible endpoints. See the
[setup guides](docs/servers/README.md).

**Is there a browser agent that keeps my data off the cloud?**
That is what Eves is for. It talks only to the server you configure, has no
analytics, and calls no other service. A model on your own computer or home
server keeps everything local.

**Can a local model actually control the browser?**
Yes. In Browse mode it reads pages, clicks, types, fills forms and works
across tabs, asking before each action on sites you have not allowed.
Results depend on the model; the [compatibility table](docs/compatibility.md)
shows how tested models did on a set of browsing tasks.

**My model has no tool calling. Will it work?**
Yes. For models without native tool calling, Eves describes the tools in the
prompt instead.

**Can other AI apps use Eves to control Chrome?**
Yes. Turn on [the bridge](docs/bridge.md) and MCP apps on your computer can
use Eves's browser tools, under the same permissions.

**Is it free?**
Yes. It is MIT licensed, and you supply the model.

## Privacy

Your chats, the pages you share and your API key go only to the server you
configure. The extension has no analytics and talks to no other service. See
the [privacy policy](PRIVACY.md) for what is stored and why each permission is
needed.

## License

[MIT](LICENSE)
