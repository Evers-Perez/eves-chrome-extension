# Chrome Web Store listing

Text for the store's forms, kept here so it changes with the extension.
Screenshots come from `npm run store:screenshots` (1280×800, in
`docs/screenshots/`, which the README also shows).

## Name

Eves (the manifest's `name`; the store reads it from the package)

## Summary (132 characters at most)

A browser agent for models you run in Ollama, LM Studio or similar. Chat, ask about a page, or give Eves permission to act on it.

The store takes the summary from the package (the manifest's `description`), so it changes with a release and not in the store's form.

## Category

Productivity / Tools

## Description

Eves puts a browser agent in Chrome's side panel, running on a model you host yourself: Ollama, LM Studio, llama.cpp, vLLM, or any OpenAI-compatible server. Your chats and pages go to your server and nowhere else, unless you turn on the bridge that lets other apps on your computer use Eves.

Chat with your model, ask about the page you're on, or attach images, PDFs and text files. The files are read in your browser.

In Browse mode you give Eves a task and it works through it in a tab group you can watch. It reads pages, follows links, clicks, types, fills in forms and works across tabs. It can also take screenshots if your model accepts images, read the console and network requests to debug a page, upload files, and record a GIF of what it did.

By default, Eves asks before it clicks or types on sites you haven't allowed. By default, it also asks on every site when it notices a step that enters a password, uploads a file, or clicks a button or link that says buy, delete or send. It can miss some. It also blocks a built-in list of banking and payment sites until you allow them. You can have Eves show you a plan to approve before it starts, and you can stop it at any time from the panel or the page.

Save a prompt as a shortcut and run it with /name. Or show Eves a task once by doing it yourself, and save that. Shortcuts can run on a schedule in background tabs, and you get a notification when one needs you.

Skills are instructions you save for things you do often. Use one with /name, or let the model load it when it fits. You can import skills written for other agents as a folder or zip.

Save files you reuse in the browser and send one with @name, or pin it so the model can read it when it's relevant.

Eves has no accounts, no analytics and no servers of its own. It's open source under the MIT license.

You need your own server to use it. Models with tool calling and 32K or more context work best, and the project's docs list the ones that have been tested.

## Single purpose

Eves lets a language model that the user runs on their own server answer
questions about web pages and carry out browsing tasks the user asks for, with
the user's permission. If the user turns on the optional bridge, apps they
connect on their own computer can use the same browser tools, with the model
those apps use.

## Permission justifications

- **Host permission (all sites):** the user sends the agent to any site they
  choose, or, with the bridge on, an app they connected does; it reads those
  pages and acts on them, and it calls the user's model server, whose address
  the user enters.
- **debugger:** sends real mouse and keyboard input (pages ignore synthetic
  events), takes screenshots of the agent's tab, and reads console and network
  messages when the user, or an app they connected through the bridge, asks it
  to debug a page. It also runs the optional JavaScript tool, which is off by
  default. Chrome shows its banner while attached.
- **scripting:** reads page text and element labels, fills form fields, shows
  the on-page stop bar, and records the steps a user demonstrates.
- **sidePanel:** the chat interface.
- **tabGroups:** keeps the tabs the agent opens in one labelled group.
- **storage / unlimitedStorage:** settings, site permissions, conversation
  history, shortcuts, skills and saved files, on the device only. History with
  screenshots or attached files, and saved files, can exceed the default
  quota.
- **alarms:** runs shortcuts the user scheduled.
- **notifications:** asks for approval when the user isn't watching a task (or
  it runs on a schedule, or an app connected through the bridge asks) and
  reports results.
- **downloads:** saves GIF recordings the user asks for.
- **nativeMessaging:** the optional, off-by-default bridge that lets MCP
  clients the user runs on their computer use the browser tools, through a
  native host the user installs themselves. What those clients read from pages
  goes to them.
- **declarativeNetRequestWithHostAccess:** removes the Origin header from the
  extension's own requests to the user's model server; Ollama refuses
  extension origins otherwise.

## Remote code

No. All of the extension's code is in its package. The optional "run
JavaScript" tool (off by default) runs code in the page after the user turns it
on in the settings. The user's own model writes that code. If the user also
turns on the bridge, the apps they connect can send code to the same tool. The
site permissions apply to both.

## Data use disclosures

- Collects: the user's messages, attached files, saved files and skills, the
  API key for their server if they entered one, and website content (page text,
  page titles and addresses, what is typed in form fields, screenshots, and
  console and network messages). Eves sends these to the user's own model
  server to do what they asked. If the user turns on the bridge, website
  content also goes to the apps they connect. What those apps do with it is up
  to them, and the model they use may be a cloud service. Nothing is sent to
  the developer.
- Not sold, not used for anything other than the extension's single purpose,
  not used for creditworthiness or lending.

Privacy policy URL: the `PRIVACY.md` file in the public repository.
