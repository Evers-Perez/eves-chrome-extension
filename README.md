<p align="center">
  <img src="public/logo.png" alt="Eves" width="96" height="96">
</p>

# Eves: a local AI browser agent for Chrome

<p>
  <a href="https://chromewebstore.google.com/detail/eves/cgabbkmblnfjjbepnljlkcmhenljcgpe"><img src="https://img.shields.io/chrome-web-store/v/cgabbkmblnfjjbepnljlkcmhenljcgpe?label=Chrome%20Web%20Store" alt="Chrome Web Store version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
</p>

Eves is a Chrome extension that puts an AI agent in the side panel, running on
a model you host yourself: Ollama, LM Studio, llama.cpp, vLLM, or anything else
that serves an OpenAI-compatible `/v1/chat/completions`. Ask it about the page
you're on, or let it browse, click, type and fill in forms for you once you've
given it permission. Your chats and pages go to your own server and nowhere
else, unless you turn on the bridge for other apps.

Think Claude in Chrome, Gemini in Chrome or ChatGPT's agent, but with a local
model and no cloud account. Browse mode handles multi-step tasks across tabs,
asks when it notices a step that enters a password, uploads a file, or clicks a
button or link that says buy, delete or send unless you turn that off, and can
run shortcuts on a schedule.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/eves/cgabbkmblnfjjbepnljlkcmhenljcgpe)**
· [Set up a model server](docs/servers/README.md) · [Tested models](docs/compatibility.md)

It's open source under the MIT license, and part of the Eves tooling family.

> Eves is still early. The [roadmap](docs/ROADMAP.md) shows what works today
> and what's planned.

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
      <p align="center">By default, Eves asks when it notices a step that clicks a button saying send, buy or delete.</p>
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

`npm run store:screenshots` generates these by driving the extension against a
mock server, so they always match the current interface.

## What it does

- Chat with your local model in the side panel. Replies stream in, and you can
  watch the model think.
- Each tab gets its own chat. Open Eves on a tab and the chat belongs to that
  tab; other tabs have their own chat or no panel at all. Switch back and it's
  where you left it, even halfway through a task.
- Ask about the page you're on, and Eves sends the page's text along with your
  question.
- Attach files with the paperclip, by dropping them on the panel, or by
  pasting: images, PDFs, and text files like Markdown, CSV, JSON or code. Text
  and PDFs are read in the browser, and images only go to models that can take
  them. Each file shows roughly how much of the context it uses, and long files
  get trimmed to fit. In Browse mode Eves can upload an attached file to a form
  on the page, and by default it asks you first.
- In Browse mode you give Eves a task and it works through it in your tab. It
  reads the page as a labelled outline, finds elements, reads text, takes
  screenshots (if the model accepts images), navigates and opens tabs, all
  inside one tab group per chat. The group goes by the chat's short title, and
  it's named after your request until the model has given the chat one. Follow-up
  messages work in the same group. Closing the panel or switching tabs doesn't
  stop the task, and it won't pull you back to its tab, not even for a
  screenshot. The group's title shows whether the task is working, needs you, or
  is done, and you get a notification if it needs your approval or finishes while
  you're somewhere else.
- You can run several tasks at once, each in its own tab and its own coloured
  tab group. The Stop button on a page stops only the task working there. The
  panel lists tasks running in other tabs with a button to jump to each, and a
  setting caps how many run at the same time (3 by default).
- It can act on the page too: click, type, press keys, scroll, hover, drag and
  fill in forms, using real input events.
- Every site is set to allow, ask or block, and Eves goes by the site in the
  tab's address bar. On "ask" sites, which is the default, Eves asks before it
  clicks or types, and you approve once, for the whole task, or always.
  Reading and opening pages needs no approval. By default, Eves also asks on
  every site, allowed ones too, when it notices a step that enters a password,
  uploads a file, or clicks a button or link that says buy, delete or send, and
  a setting turns that off. It can miss some. By default, a built-in list of
  banking, payment and account security sites stays blocked unless you allow
  them. If you like, Eves can propose a plan for you to approve before it
  starts. The Ask / Auto switch in the panel lets a task run without asking on
  sites you haven't set; blocked sites still apply, and Eves still asks when it
  notices a step that enters a password, uploads a file or clicks a button that
  says buy, delete or send, unless you've turned that off.
- While Eves is working on a page, you'll see a frame around it and a Stop
  button.
- For debugging and odd jobs, it can read console messages and network
  requests, resize the window, upload files (ones the model wrote, downloads,
  or a screenshot), record what it does as a GIF in your Downloads folder, and
  run several actions in one step. It can also run JavaScript in pages, but
  that's off until you turn it on.
- Chats are saved in a history. Each one goes by the short title the model gave
  it, or by its first message if it has none. Save any prompt as a shortcut and
  run it with `/name`, or show Eves a task once by recording your own clicks and
  typing, and save that instead. Shortcuts can run on a schedule (daily, on days
  you pick, or every few hours) in background tabs, and you get a notification
  when one needs approval or finishes.
- Save files you reuse in the browser, like a resume, a style guide or a price
  list. Type `@` to send one with a message, or pin it so the model sees its
  name and description in every chat and reads it when it's relevant. In Browse
  mode Eves can upload a saved file to a page, and by default it asks you first.
- Skills are saved instructions for things you do often, like how to fill in
  your expense form or the tone you write in, with optional reference files.
  Pick one from the `/` menu (the same one shortcuts use), or let the model
  load one on its own when it fits; until then it only sees names and
  descriptions. Ask Eves to make a skill and it saves it, ready to run with
  `/name`. Skills import and export as a folder or zip with a `SKILL.md`, so
  skills written for other agents work too. Eves reads a skill's instructions and
  reference files, and never runs scripts that come with it.
- Turn on the bridge and AI apps on your computer that speak MCP can use
  Eves's browser tools, with the same permissions. See
  [the bridge](docs/bridge.md).
- Models without tool calling still work: Eves describes the tools in the
  prompt instead.
- Light and dark themes follow your system by default, or you can pick one in
  settings.

The [roadmap](docs/ROADMAP.md) walks through how it was built, phase by phase.

## Requirements

- Chrome 120 or newer.
- An OpenAI-compatible server. Out of the box Eves points at Ollama on
  `http://localhost:11434`. See [server setup](docs/servers/README.md) and the
  [models that have been tested](docs/compatibility.md).

## Install

1. Add Eves from the
   [Chrome Web Store](https://chromewebstore.google.com/detail/eves/cgabbkmblnfjjbepnljlkcmhenljcgpe).
2. A welcome page opens. It looks for a server on your computer, connects to it
   and helps you pick a model.
3. Click the Eves icon in the toolbar to open the side panel on the current
   tab. Every tab you open it on gets its own chat.

The [setup guides](docs/servers/README.md) walk through each server, and the
[compatibility table](docs/compatibility.md) lists the models tested so far.

### From a build

To run a version that isn't in the store yet:

1. Download the zip from the latest
   [release](../../releases) and unzip it, or build it yourself with
   `npm install && npm run build` (the output lands in `.output/chrome-mv3`).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.

## FAQ

**Can I use Ollama (or LM Studio) in Chrome's side panel?**
Yes. Install Eves, start your server, and the welcome page will find it. Ollama
on `http://localhost:11434` is the default; LM Studio, llama.cpp and vLLM work
through their OpenAI-compatible endpoints. The
[setup guides](docs/servers/README.md) have the details.

**Is there a browser agent that keeps my data off the cloud?**
That's why Eves exists. It sends your chats and pages to the server you set up
and nowhere else, unless you turn on the bridge for other apps. It has no
analytics and calls no other service. Run the model on your own computer or
home server and everything stays local.

**Can a local model actually control the browser?**
Yes. In Browse mode Eves reads pages, clicks, types, fills in forms and works
across tabs. By default, it asks before it clicks or types on sites you haven't
allowed. How well it does depends on the model. The
[compatibility table](docs/compatibility.md) shows how the tested models did on
a set of browsing tasks.

**My model has no tool calling. Will it work?**
Yes. Eves describes the tools in the prompt instead.

**Can other AI apps use Eves to control Chrome?**
Yes. Turn on [the bridge](docs/bridge.md) and MCP apps on your computer can
use Eves's browser tools, with the same permissions.

**Is it free?**
Yes. It's MIT licensed, and you bring your own model.

## Privacy

Your chats, the pages you share and your API key go to the server you
configure and nowhere else. If you turn on the bridge for other apps, what they
read from pages goes to them too. The extension has no analytics and doesn't
talk to any other service. The [privacy policy](PRIVACY.md) explains what's
stored and why each permission is needed.

## License

[MIT](LICENSE)
