# Chrome Web Store listing

Text for the store's forms, kept here so it changes with the extension.
Screenshots come from `npm run store:screenshots` (1280×800, in
`docs/screenshots/`, which the README also shows).

## Name

Eves (the manifest's `name`; the store reads it from the package)

## Summary (132 characters at most)

A browser agent for the models you run yourself, like Ollama or LM Studio:
chat, read pages and act on them, with your permission.

## Category

Productivity / Tools

## Description

Eves puts a browser agent in Chrome's side panel, powered by a model you run
yourself: Ollama, LM Studio, llama.cpp, vLLM, or any OpenAI-compatible server.
Your chats and pages go to your server and nowhere else.

**Chat** with your model, ask about the page you are on, or attach files:
images, PDFs and text files, read in your browser.

**Skills:** save instructions for tasks you do often, and use them with
/name, or let the model load one when it fits. Import skills written for
other agents as a folder or zip.

**Saved files:** keep files in the browser and send one with @name, or pin it
so the model can read it when it is relevant.

**Browse:** give it a task and it reads pages, follows links, clicks, types,
fills forms and works across tabs, in a tab group you can watch. It can take
screenshots (with vision models), read the console and network requests to
debug a page, upload files and record a GIF of what it did.

**You stay in control.** On sites you have not allowed, Eves asks before every
action. Purchases, deletions, sending, passwords and uploads are always
confirmed. Banking and payment sites are blocked until you allow them. You
can require a plan before it starts, and stop it at any time from the panel or
the page.

**Workflows:** save prompts as shortcuts and run them with /name. Show Eves a
task once by doing it yourself, and save it. Run shortcuts on a schedule, in
background tabs, with a notification when one needs you.

Eves has no accounts, no analytics and no servers of its own. It is open
source under the MIT license.

Needs a model server. Models with tool calling and 32K or more context work
best; the setup guides list tested models.

## Single purpose

Eves lets a language model that the user runs on their own server answer
questions about web pages and carry out browsing tasks the user asks for, with
the user's permission.

## Permission justifications

- **Host permission (all sites):** the user sends the agent to any site they
  choose; it reads those pages and acts on them, and it calls the user's model
  server, whose address the user enters.
- **debugger:** sends real mouse and keyboard input (pages ignore synthetic
  events), takes screenshots of the agent's tab, and reads console and network
  messages when the user asks it to debug a page. Chrome shows its banner
  while attached.
- **scripting:** reads page text and element labels, fills form fields, shows
  the on-page stop bar, and records the steps a user demonstrates.
- **sidePanel:** the chat interface.
- **tabGroups:** keeps the tabs the agent opens in one labelled group.
- **storage / unlimitedStorage:** settings, site permissions, conversation
  history, shortcuts, skills and saved files, on the device only. History with
  screenshots or attached files, and saved files, can exceed the default
  quota.
- **alarms:** runs shortcuts the user scheduled.
- **notifications:** asks for approval when the user isn't watching a task
  (or it runs on a schedule) and reports results.
- **downloads:** saves GIF recordings the user asks for.
- **nativeMessaging:** the optional, off-by-default bridge that lets MCP
  clients the user runs on their computer use the browser tools, through a
  native host the user installs themselves.
- **declarativeNetRequestWithHostAccess:** removes the Origin header from the
  extension's own requests to the user's model server; Ollama refuses
  extension origins otherwise.

## Remote code

No. All code is in the package. The optional "run JavaScript" tool (off by
default) runs code the user's own model writes, in the page, after the
user turns it on.

## Data use disclosures

- Collects: website content (sent only to the user's own model server, to do
  what they asked), and the user's messages. Nothing is sent to the developer.
- Not sold, not used for anything other than the extension's single purpose,
  not used for creditworthiness or lending.

Privacy policy URL: the `PRIVACY.md` file in the public repository.
