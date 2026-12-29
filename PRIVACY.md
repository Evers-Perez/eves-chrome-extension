# Privacy policy

_Last updated: 2026-12-29_

Eves is a browser extension that lets a language model **you** choose read and
act on web pages for you. It is built to keep your data between your browser
and your own model server.

## What Eves sends, and where

Eves sends data only to the model server you configure in its settings, for
example Ollama on your own computer, and, if you turn on the bridge, to the
apps you connect to it (see [below](#the-bridge-for-other-apps)). To the model
server it sends:

- the messages you write, and the replies so far in that conversation;
- files you attach to a message: their text (PDF text is extracted in your
  browser, not by an outside service) and, for models that accept images,
  the images themselves;
- your saved files when you use them: a file you add to a message with `@`,
  and, for files you pinned, their names and descriptions in every
  conversation and their contents when the model reads one;
- the names and descriptions of your skills that the model may pick, and the
  full instructions and reference files of a skill when you choose it or the
  model loads it;
- when you ask about a page or start a browse task, the content Eves reads
  from pages for the model: page text, page titles and addresses, element
  labels, form values (the value of a password field is left out while the
  page hides it), screenshots, and, if you use those tools, the page's console
  messages and network requests. A browse task sends the title and address of
  the page it starts on, even when that site is blocked;
- your API key, if you entered one, so the server accepts the request.

If you turn on the setting that lets the model run JavaScript (off by
default), the model can read anything the page's own scripts can, including
field values.

What the server does with that data is up to the server. If you point Eves at
a server run by someone else, its operator can see everything above.

Eves itself has **no analytics, no telemetry, no crash reporting, no accounts
and no servers of its own**. It makes no requests to its developers or any
other third party.

Pages that Eves visits or acts on for you see the same requests as if you had
visited them. When the model asks to upload a file from a web address, Eves
downloads it from that address without your cookies. A file you attached goes
to a page only when the model uploads it there in a browse task, which asks
you first unless you've turned that check off.

## What Eves keeps on your computer

In the browser's extension storage, on this device only (it is not synced):

- settings, including the server address and API key;
- your site permissions (allow, ask or block per site);
- up to 100 recent conversations, each with the short title the model gave it,
  if it has one. You can delete them one by one or all at once from the
  history, and that deletes the title too. Files attached to a message are
  kept with it, up to about 512 KB of text or image data each; for larger
  files only the name, type and size are kept;
- your shortcuts and their schedules;
- your skills, including any you imported and their reference files. Eves
  keeps only text files from an imported skill and never runs its scripts;
- your saved files (up to 10 MB each and 200 MB in all), until you delete
  them. Clearing the conversation history does not delete them;
- while you record a shortcut, the steps you take in that tab (cleared when
  you stop, and leaving out the value of a password field while the page
  hides it).

Console and network messages are kept in memory only while a task runs.
Until you close the browser, Eves also keeps in memory what it needs to carry
on: the chat open in each tab, the replies and steps of up to 20 tasks, the
list of running tasks, the name and colour of each chat's tab group and, while
the bridge is on, the names of the apps using it. Deleting a chat from the
history doesn't clear these. Closing the browser does. Chrome also saves tab
groups itself, names included, and Eves can't delete them there. A group's name
can stay on your computer after you close the group or the browser. If you sync
history and tabs in Chrome, Chrome may sync your tab groups with your Google
Account too.
GIF recordings are saved to your Downloads folder when you ask for one.
Uninstalling Eves deletes everything it stored.

## Why Eves asks for its permissions

| Permission                            | Used for                                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Access to all sites                   | Reading and acting on the pages you send it to, and reaching your model server                  |
| `debugger`                            | Real clicks and typing, screenshots, and console and network messages                           |
| `scripting`                           | Reading page content and labels, and recording a shortcut you demonstrate                       |
| `sidePanel`                           | The chat panel                                                                                  |
| `tabGroups`                           | Keeping the tabs a task uses in one group                                                       |
| `storage`, `unlimitedStorage`         | Settings, history and shortcuts on your device                                                  |
| `alarms`                              | Running scheduled shortcuts                                                                     |
| `notifications`                       | Asking for approval when you aren't watching a task (or it is scheduled), and reporting results |
| `downloads`                           | Saving GIF recordings                                                                           |
| `nativeMessaging`                     | The optional bridge that lets apps on your computer use Eves's browser tools (off by default)   |
| `declarativeNetRequestWithHostAccess` | Removing the `Origin` header from requests to your model server, which Ollama otherwise refuses |

## The bridge for other apps

Off by default. When you turn it on, Eves talks to a small program on your
computer (`eves-bridge`) that you installed yourself. Apps on this computer
that you configure to use it (MCP clients) can then ask Eves to read pages and
act in your browser. What they read (page content, page titles and addresses,
screenshots, console and network messages) goes to those apps, and from there
to whatever model they use, which may be a cloud service. Reading a page and
acting on it follow your site permissions, and Eves asks you with a
notification in the cases listed under [Your control](#your-control). A
connected app can also see the titles and addresses of the tabs it works in,
even on a blocked site. The bridge accepts only connections that
present the token in its folder. On macOS and Linux, only your user account
can read that folder. On Windows, it has the permissions of the folder it's in,
which is your user folder unless you chose another.

## Your control

- Eves goes by the site in the tab's address bar when it checks your site
  permissions. It clicks and types only on sites you allow, or after you
  approve it. One approval can cover a single action or the whole task. If you
  switch browse mode to Auto, it also clicks and types without asking on sites
  you haven't set; you can switch back to Ask at any time. By default, Eves
  also asks on every site when it notices a step that enters a password,
  uploads a file, or clicks a button or link that says buy, delete or send, and
  a setting turns that off. It reads the English words on a button, link or
  field label and in the page's address, so it can miss one of these, for
  example on a page in another language. By default, a built-in list of
  banking and payment sites is blocked until you allow them.
- You can stop any task from the panel or from the bar Eves shows on the page.
- You can delete your history at any time.

## Changes and contact

Changes to this policy are made in this file, in the project's public
repository, with the date above updated. Questions: open an issue in the
repository.
