# Copy deck: the side panel and the text the background produces

Status: proposed. Not approved by Evers yet.

This deck lists every string a person reads in the side panel (`P-`), and every string the background produces for a person (`B-`). Each row has the text as it ships on `develop` at ed0c4fa and the text it should become. It applies `docs/design/wording.md`: the rules W1 to W10 and the glossary names. Most rows are `keep`, because most strings are already plain.

How to read the table:

- `Text now` is quoted exactly. `{name}`, `{n}` and similar stand for a value filled in at run time. A string that changes with a count or a state has one row per variant. `(none)` means the control has no text of that kind today.
- `Proposed` is the text that ships, or `keep`. `\n` is a line break in a multi-line string.
- `Rule` is a `W` number or a glossary name from `wording.md`. It is empty for `keep`.
- `Model reads it` is `yes` when the same string, or a piece of it, also goes to the model. A piece is named in "Changes that need code, not only text" at the end.
- Quote marks are left as the source has them. The panel uses “curly” quotes in step titles and the background uses straight quotes in prompts. The deck doesn't propose a change there.
- Tool `summary` strings go to the person only. A tool's returned text, the tool descriptions, the system prompts and the tool errors that only the model needs are out of scope (`wording.md`, "Out of scope").
- A `ToolError` that the step list shows is listed at the end of the background part, marked `yes`, with `keep`. Argument checks the model fixes in its next call (`"url" must be a non-empty string.`) are not listed; see the note there.

A row in the table is the contract for the engineers who apply it. Where a proposal needs more than editing a string, it says so in the `Proposed` cell and the last section explains how.

## Side panel

```text
| ID | Where | Text now | Proposed | Rule | Model reads it |
| --- | --- | --- | --- | --- | --- |
```

### App.tsx: header

| ID    | Where                                                            | Text now                                                                                                                                 | Proposed                                                                                                                                   | Rule            | Model reads it |
| ----- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | -------------- |
| P-001 | Header, before a server is connected, title                      | `Eves`                                                                                                                                   | keep                                                                                                                                       |                 |                |
| P-002 | Header, model picker, accessible name                            | `Model`                                                                                                                                  | keep                                                                                                                                       |                 |                |
| P-003 | Header, mode switch, group name                                  | `Mode`                                                                                                                                   | keep                                                                                                                                       |                 |                |
| P-004 | Header, mode switch, first option                                | `Chat`                                                                                                                                   | keep                                                                                                                                       |                 |                |
| P-005 | Header, mode switch, second option                               | `Browse`                                                                                                                                 | keep                                                                                                                                       |                 |                |
| P-006 | Header, Chat option, tooltip                                     | `Chat with the model`                                                                                                                    | keep                                                                                                                                       |                 |                |
| P-007 | Header, Browse option, tooltip                                   | `Let the model read and navigate pages to do a task`                                                                                     | `Let Eves read and navigate pages to do a task`                                                                                            | Eves acts       |                |
| P-008 | Above the message box in Browse, Ask and Auto switch, group name | `Approvals`                                                                                                                              | keep                                                                                                                                       |                 |                |
| P-009 | Ask and Auto switch, first option                                | `Ask`                                                                                                                                    | keep                                                                                                                                       |                 |                |
| P-010 | Ask and Auto switch, second option                               | `Auto`                                                                                                                                   | keep                                                                                                                                       |                 |                |
| P-011 | Ask and Auto switch, Ask tooltip                                 | `Ask before clicking, typing or pressing keys on sites you have not allowed`                                                             | `Ask before clicking, typing or pressing keys on sites you haven't allowed`                                                                | W8              |                |
| P-012 | Ask and Auto switch, Auto tooltip                                | `Act without asking on sites you have not set. Blocked sites stay blocked, and risky actions are still confirmed if that setting is on.` | `Act without asking on sites you haven't set. Blocked sites stay blocked, and Eves still asks before risky actions if that setting is on.` | W8, W7          |                |
| P-013 | Header, New chat button, tooltip                                 | `New chat`                                                                                                                               | keep                                                                                                                                       |                 |                |
| P-014 | Header, New chat button, accessible name                         | `New chat`                                                                                                                               | keep                                                                                                                                       |                 |                |
| P-015 | Header, folder button, tooltip                                   | `Saved files`                                                                                                                            | keep                                                                                                                                       |                 |                |
| P-016 | Header, folder button, accessible name                           | `Files`                                                                                                                                  | `Saved files`                                                                                                                              | W2, Saved files |                |
| P-017 | Header, History button, tooltip                                  | `History`                                                                                                                                | keep                                                                                                                                       |                 |                |
| P-018 | Header, History button, accessible name                          | `History`                                                                                                                                | keep                                                                                                                                       |                 |                |
| P-019 | Header, Settings button, tooltip                                 | `Settings`                                                                                                                               | keep                                                                                                                                       |                 |                |
| P-020 | Header, Settings button, accessible name                         | `Settings`                                                                                                                               | keep                                                                                                                                       |                 |                |

The header buttons agree in words in every pair above. The folder button is the one that didn't: its accessible name and its tooltip now both read `Saved files`, and the view it opens takes the same name.

### App.tsx: empty states and message box

| ID    | Where                                                                            | Text now                                                                                                                                                                               | Proposed                                                                                                                                                           | Rule                            | Model reads it |
| ----- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- | -------------- |
| P-021 | Empty panel, logo, alt text (both empty states)                                  | `Eves`                                                                                                                                                                                 | keep                                                                                                                                                               |                                 |                |
| P-022 | Empty panel before a server is connected                                         | `Connect a server to start chatting with your own model.`                                                                                                                              | keep                                                                                                                                                               |                                 |                |
| P-023 | Empty panel before a server is connected, button                                 | `Open settings`                                                                                                                                                                        | keep                                                                                                                                                               |                                 |                |
| P-024 | Empty panel in Browse, switch on Ask                                             | `Give {model} a task. It works in this tab and any tabs it opens, in a tab group named after the task, and asks before acting on sites you have not allowed.`                          | `Give Eves a task. It asks before acting on sites you haven't allowed.`                                                                                            | Eves acts, W4, W8               |                |
| P-025 | Empty panel in Browse, switch on Auto                                            | `Give {model} a task. It works in this tab and any tabs it opens, in a tab group named after the task, and acts without asking on sites you have not set (Auto).`                      | `Give Eves a task. It acts without asking on sites you haven't set.`                                                                                               | Eves acts, W4, W8, Ask and Auto |                |
| P-026 | Empty panel in Chat                                                              | `Chatting with {model} on your server.`                                                                                                                                                | keep                                                                                                                                                               |                                 |                |
| P-027 | Empty panel in Chat, button                                                      | `Summarize this page`                                                                                                                                                                  | keep                                                                                                                                                               |                                 |                |
| P-028 | Empty panel in Chat, the message that button sends                               | `Summarize this page.`                                                                                                                                                                 | keep                                                                                                                                                               |                                 | yes            |
| P-029 | Message box, Chat mode, placeholder                                              | `Ask anything`                                                                                                                                                                         | `Ask Eves`                                                                                                                                                         | W9                              |                |
| P-030 | Message box, Browse mode, placeholder                                            | `What should Eves do?`                                                                                                                                                                 | keep                                                                                                                                                               |                                 |                |
| P-031 | Above the message box, Ask about this page with no tab                           | `No web page is open.`                                                                                                                                                                 | `There's no web page to read. Open one and try again.`                                                                                                             | W10, W8                         |                |
| P-032 | Above the message box, files being read, one file                                | `Reading the file…`                                                                                                                                                                    | keep                                                                                                                                                               |                                 |                |
| P-033 | Above the message box, files being read, several files                           | `Reading the files…`                                                                                                                                                                   | keep                                                                                                                                                               |                                 |                |
| P-034 | Above the message box, image files and the model can't see images, one file      | `{model} can't see images, so {name} is not sent. Pick a model that accepts images, or set Screenshots to On in the settings if this one does.`                                        | `{model} can't see images, so {name} won't be sent. Pick a model that accepts images, or set Screenshots to On in the settings if this one does.`                  | W8                              |                |
| P-035 | Above the message box, image files and the model can't see images, several files | `{model} can't see images, so {names} are not sent. Pick a model that accepts images, or set Screenshots to On in the settings if this one does.`                                      | `{model} can't see images, so {names} won't be sent. Pick a model that accepts images, or set Screenshots to On in the settings if this one does.`                 | W8                              |                |
| P-036 | Above the message box, files and chat too long for the context                   | `With these files the conversation comes to about {n}K tokens, more than the {m}K context budget. The server may drop the start of the conversation; start a new chat to keep it all.` | `With these files, this chat comes to about {n}K tokens, over the {m}K context budget. The server may drop the start of the chat. Start a new chat to avoid that.` | chat, W6                        |                |
| P-037 | Above the message box, recording a shortcut, tab open                            | `Recording your steps in “{title}”.`                                                                                                                                                   | keep                                                                                                                                                               |                                 |                |
| P-038 | Above the message box, recording a shortcut, tab closed                          | `The recorded tab was closed.`                                                                                                                                                         | keep                                                                                                                                                               |                                 |                |
| P-039 | Above the message box, recording a shortcut, one step so far                     | `1 so far.`                                                                                                                                                                            | `1 step so far.`                                                                                                                                                   | W1                              |                |
| P-040 | Above the message box, recording a shortcut, any other count                     | `{n} so far.`                                                                                                                                                                          | `{n} steps so far.`                                                                                                                                                | W1                              |                |
| P-041 | Above the message box, recording a shortcut, button                              | `Stop recording`                                                                                                                                                                       | keep                                                                                                                                                               |                                 |                |
| P-042 | Above the message box in Browse, record button, tooltip                          | `Do a task yourself while Eves watches, then save it as a shortcut`                                                                                                                    | keep                                                                                                                                                               |                                 |                |
| P-043 | Above the message box in Browse, record button                                   | `Record a workflow`                                                                                                                                                                    | `Record a shortcut`                                                                                                                                                | shortcut                        |                |
| P-044 | Above the message box in Chat, page chip, off                                    | `Ask about this page`                                                                                                                                                                  | keep                                                                                                                                                               |                                 |                |
| P-045 | Above the message box in Chat, page chip, off, tooltip                           | `Send the text of the current page with your message`                                                                                                                                  | keep                                                                                                                                                               |                                 |                |
| P-046 | Above the message box in Chat, page chip, on, label                              | `{pageTitle}`                                                                                                                                                                          | keep                                                                                                                                                               |                                 |                |
| P-047 | Above the message box in Chat, page chip, on, label when the page has no title   | `This page`                                                                                                                                                                            | keep                                                                                                                                                               |                                 |                |
| P-048 | Above the message box in Chat, page chip, on, tooltip                            | `{pageTitle}`                                                                                                                                                                          | keep                                                                                                                                                               |                                 |                |
| P-049 | Above the message box in Chat, page chip, on, accessible name                    | `{pageTitle}`                                                                                                                                                                          | `Ask about this page: {pageTitle}`                                                                                                                                 | W2                              |                |
| P-050 | History view, title bar                                                          | `History`                                                                                                                                                                              | keep                                                                                                                                                               |                                 |                |
| P-051 | Saved files view, title bar                                                      | `Files`                                                                                                                                                                                | `Saved files`                                                                                                                                                      | W2, Saved files                 |                |

`Ask about this page` has four words, one over W3. It stays because it is the name of a feature: the settings page quotes it, the end-to-end tests find the button by it, and a three word label would need `Ask this page`, which says less. This is the one place the deck keeps a label past W3 without the permission exception, and the handoff says so.

When the chip is on, it shows the page title and nothing says what it does. The proposed accessible name keeps the title and adds the action. The visible text stays the title.

### PanelView.tsx

| ID    | Where                                              | Text now             | Proposed | Rule | Model reads it |
| ----- | -------------------------------------------------- | -------------------- | -------- | ---- | -------------- |
| P-052 | Any view's title bar, back button, accessible name | `Back to chat`       | keep     |      |                |
| P-053 | Any view's title bar, back button, tooltip         | `Back to chat (Esc)` | keep     |      |                |

The tooltip adds the key, as the wording guide's Tooltips pattern allows. The words agree.

### Composer.tsx

| ID    | Where                                                                   | Text now                                    | Proposed       | Rule        | Model reads it |
| ----- | ----------------------------------------------------------------------- | ------------------------------------------- | -------------- | ----------- | -------------- |
| P-054 | Menu opened by typing `/` or `@`, accessible name when files are listed | `Saved files`                               | keep           |             |                |
| P-055 | Menu opened by typing `/`, accessible name                              | `Shortcuts and skills`                      | keep           |             |                |
| P-056 | Menu, a skill, kind label                                               | `Skill`                                     | keep           |             |                |
| P-057 | Menu, a shortcut, kind label                                            | `Shortcut`                                  | keep           |             |                |
| P-058 | Menu, a pinned saved file, kind label                                   | `Pinned file`                               | keep           |             |                |
| P-059 | Menu, a saved file, kind label                                          | `File`                                      | `Saved file`   | Saved files |                |
| P-060 | Menu, a skill, second line                                              | `{description}`                             | keep           |             |                |
| P-061 | Menu, a saved file, second line                                         | `{size} · {description}`                    | keep           |             |                |
| P-062 | Menu, a shortcut that runs in Browse, second line                       | `Browse · {prompt}`                         | keep           |             |                |
| P-063 | Menu, a shortcut that runs in Chat, second line                         | `{prompt}`                                  | keep           |             |                |
| P-064 | Message box, paperclip button, accessible name                          | `Attach files`                              | keep           |             |                |
| P-065 | Message box, paperclip button, tooltip                                  | `Attach files (or drop or paste them here)` | `Attach files` | W5          |                |
| P-066 | Message box, file picker behind the paperclip (hidden, not reachable)   | `Files to attach`                           | keep           |             |                |
| P-067 | Message box, accessible name                                            | `Message`                                   | keep           |             |                |
| P-068 | Message box, panel not connected to a server                            | `Connect a server to start`                 | keep           |             |                |
| P-069 | Message box, no placeholder given (fallback)                            | `Ask anything`                              | `Ask Eves`     | W9          |                |
| P-070 | Message box, send button, accessible name                               | `Send`                                      | keep           |             |                |
| P-071 | Message box, send button, tooltip                                       | (none)                                      | `Send (Enter)` | W5          |                |
| P-072 | Message box, stop button, accessible name                               | `Stop`                                      | keep           |             |                |
| P-073 | Message box, stop button, tooltip                                       | (none)                                      | `Stop`         | W5          |                |

Send and Stop are the only icon buttons without a tooltip (`icons.md`, section 6, problem 3). The tooltip for Send adds the key. The tooltip for Stop is the label.

### Message.tsx: thinking

| ID    | Where                                               | Text now            | Proposed           | Rule     | Model reads it |
| ----- | --------------------------------------------------- | ------------------- | ------------------ | -------- | -------------- |
| P-074 | Reply, thinking toggle, while the model is thinking | `Thinking…`         | keep               |          |                |
| P-075 | Reply, thinking toggle, done, time known            | `Thought for {n} s` | `Thinking · {n} s` | thinking |                |
| P-076 | Reply, thinking toggle, done, no time               | `Thoughts`          | `Thinking`         | thinking |                |

The toggle keeps the time. How long the model thought tells a person whether their `Reasoning effort` setting is worth it. The chevron is hidden from screen readers and `aria-expanded` says open or closed.

### Message.tsx: step titles

The step title is the tool's label plus one detail from its arguments. The step summary, from the tool, sits beside it. Together they read `Click "Send message"`. The rows for the summaries are under the tools in the background part.

| ID    | Where                                                      | Text now                | Proposed            | Rule | Model reads it |
| ----- | ---------------------------------------------------------- | ----------------------- | ------------------- | ---- | -------------- |
| P-077 | Step list, title of a plan step                            | `Plan`                  | `Propose a plan`    | W7   |                |
| P-078 | Step list, title of a read page step                       | `Read the page`         | keep                |      |                |
| P-079 | Step list, title of a find step                            | `Find`                  | keep                |      |                |
| P-080 | Step list, title of a read page text step                  | `Read the text`         | keep                |      |                |
| P-081 | Step list, title of a screenshot step                      | `Screenshot`            | `Take a screenshot` | W7   |                |
| P-082 | Step list, title of a zoom step                            | `Zoom in`               | keep                |      |                |
| P-083 | Step list, title of a click step                           | `Click`                 | keep                |      |                |
| P-084 | Step list, title of a type step                            | `Type`                  | keep                |      |                |
| P-085 | Step list, title of a form field step                      | `Set field`             | keep                |      |                |
| P-086 | Step list, title of a key press step                       | `Press`                 | keep                |      |                |
| P-087 | Step list, title of a scroll step                          | `Scroll`                | keep                |      |                |
| P-088 | Step list, title of a hover step                           | `Hover`                 | keep                |      |                |
| P-089 | Step list, title of a drag step                            | `Drag`                  | keep                |      |                |
| P-090 | Step list, title of a JavaScript step                      | `Run script`            | keep                |      |                |
| P-091 | Step list, title of a resize step                          | `Resize the window`     | keep                |      |                |
| P-092 | Step list, title of an upload step                         | `Upload`                | keep                |      |                |
| P-093 | Step list, title of a skill step                           | `Use skill`             | keep                |      |                |
| P-094 | Step list, title of a saved file step                      | `Read saved file`       | keep                |      |                |
| P-095 | Step list, title of a GIF recording step                   | `Recording`             | `Record a GIF`      | W7   |                |
| P-096 | Step list, title of a batch step                           | `Several actions`       | keep                |      |                |
| P-097 | Step list, title of a console step                         | `Read the console`      | keep                |      |                |
| P-098 | Step list, title of a network step                         | `Read network requests` | keep                |      |                |
| P-099 | Step list, title of a go to step                           | `Go to`                 | keep                |      |                |
| P-100 | Step list, title of a list tabs step                       | `List tabs`             | keep                |      |                |
| P-101 | Step list, title of an open tab step                       | `Open a tab`            | keep                |      |                |
| P-102 | Step list, title of a switch tab step                      | `Switch tab`            | keep                |      |                |
| P-103 | Step list, a step with a tool the panel has no label for   | `{tool name}`           | keep                |      |                |
| P-104 | Step list, title of a find step, detail                    | `Find “{query}”`        | keep                |      |                |
| P-105 | Step list, title of a go to step, detail                   | `Go to {url}`           | keep                |      |                |
| P-106 | Step list, title of a go to step, back                     | `Go to back`            | `Go back`           | W7   |                |
| P-107 | Step list, title of a go to step, forward                  | `Go to forward`         | `Go forward`        | W7   |                |
| P-108 | Step list, title of a key press step, detail               | `Press {keys}`          | keep                |      |                |
| P-109 | Step list, title of a scroll step, detail                  | `Scroll {direction}`    | keep                |      |                |
| P-110 | Step list, title of a step that targets an element, detail | `{label} [{ref}]`       | `{label}`           | W1   |                |

`Screenshot` and `Recording` are nouns, and `Plan` too. The step text pattern wants a verb first, so these take one. The other titles already do.

### Message.tsx: steps

| ID    | Where                                               | Text now                                 | Proposed                                        | Rule        | Model reads it |
| ----- | --------------------------------------------------- | ---------------------------------------- | ----------------------------------------------- | ----------- | -------------- |
| P-111 | Reply, step list, accessible name                   | `Steps`                                  | keep                                            |             |                |
| P-112 | Step list, a step that is running, accessible name  | `{title} {summary}` (the icon is hidden) | `{title} {summary}, working`                    | Status text |                |
| P-113 | Step list, a step that is done, accessible name     | `{title} {summary}` (the icon is hidden) | `{title} {summary}, done`                       | Status text |                |
| P-114 | Step list, a step that failed, accessible name      | `{title} {summary}` (the icon is hidden) | `{title} {summary}, failed`                     | Status text |                |
| P-115 | Step list, a step that failed, row text when closed | (none)                                   | `{summary, or the first sentence of the error}` | W10         | yes            |
| P-116 | Step list, a step opened, details                   | `{args as JSON}`                         | keep                                            |             |                |
| P-117 | Step list, a step opened, error                     | `{error}`                                | keep                                            |             | yes            |

A person with a screen reader gets no word for how a step went (`icons.md`, section 6, problem 2). The three words are the status words of the guide: `working`, `done`, `failed`. They follow the title after a comma, so `Click "Send message", done`. The text sits in a visually hidden `<span>`, and the icon stays hidden.

A failed step shows its reason only after it is opened. The summary slot of a failed step takes the first sentence of the error when the tool gave no summary. The error stays in the details too.

### Message.tsx: approvals

| ID    | Where                                                           | Text now                                                                               | Proposed                                                                                | Rule | Model reads it |
| ----- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---- | -------------- |
| P-118 | Plan approval, accessible name                                  | `Approve this plan?`                                                                   | keep                                                                                    |      |                |
| P-119 | Plan approval, title                                            | `Approve this plan?`                                                                   | keep                                                                                    |      |                |
| P-120 | Plan approval, text under the steps                             | `Eves may act on {sites} without asking each time. Risky actions are still confirmed.` | `Eves may act on {sites} without asking each time. It still asks before risky actions.` | W7   |                |
| P-121 | Plan approval, text under the steps when the plan names no site | `No sites to act on.`                                                                  | keep                                                                                    |      |                |
| P-122 | Plan approval, approve button                                   | `Approve plan`                                                                         | keep                                                                                    |      |                |
| P-123 | Plan approval, deny button                                      | `Reject`                                                                               | `Deny`                                                                                  | Deny |                |
| P-124 | Action approval, accessible name                                | `Approve this action?`                                                                 | keep                                                                                    |      |                |
| P-125 | Action approval, title                                          | `Allow on {site}?`                                                                     | keep                                                                                    |      |                |
| P-126 | Action approval, risk line                                      | `This {risk}.`                                                                         | keep                                                                                    |      |                |
| P-127 | Action approval, first button                                   | `Allow once`                                                                           | keep                                                                                    |      |                |
| P-128 | Action approval, second button                                  | `Allow for this task`                                                                  | keep                                                                                    |      |                |
| P-129 | Action approval, third button                                   | `Always allow on this site`                                                            | keep                                                                                    |      |                |
| P-130 | Action approval, fourth button                                  | `Deny`                                                                                 | keep                                                                                    |      |                |

The action line under the title is the description of the tool. Its rows are in the background part. The three scope buttons stay past three words because they say how far the permission reaches (W3). When the action is risky, only `Allow once` and `Deny` show.

### Message.tsx: Save as shortcut

| ID    | Where                                                                   | Text now           | Proposed                                                  | Rule | Model reads it |
| ----- | ----------------------------------------------------------------------- | ------------------ | --------------------------------------------------------- | ---- | -------------- |
| P-131 | Your message, Save as shortcut button                                   | `Save as shortcut` | keep                                                      |      |                |
| P-132 | Your message, Save as shortcut form, label                              | `Shortcut name`    | keep                                                      |      |                |
| P-133 | Your message, Save as shortcut form, placeholder                        | `standup`          | keep                                                      |      |                |
| P-134 | Your message, Save as shortcut form, save button                        | `Save`             | keep                                                      |      |                |
| P-135 | Your message, Save as shortcut form, cancel button                      | `Cancel`           | keep                                                      |      |                |
| P-136 | Your message, Save as shortcut form, after saving                       | `Saved as /{name}` | keep                                                      |      |                |
| P-137 | Your message, Save as shortcut form, error that is not a shortcut error | `{message}`        | `Eves couldn't save the shortcut. Try again. ({message})` | W10  |                |

### Message.tsx: your message and the reply

| ID    | Where                                               | Text now                                                                   | Proposed                   | Rule        | Model reads it |
| ----- | --------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------- | ----------- | -------------- |
| P-138 | Your message, chip for the page that went with it   | `{title or address}`                                                       | `Page: {title or address}` | W2          |                |
| P-139 | Your message, chip for the page, tooltip            | `{address}`                                                                | keep                       |             |                |
| P-140 | Your message, chip for a shortcut                   | `/{name}`                                                                  | keep                       |             |                |
| P-141 | Your message, chip for a skill                      | `Using skill: {name}`                                                      | keep                       |             |                |
| P-142 | Your message, chip for a skill, tooltip             | `The skill's instructions went with this message`                          | keep                       |             |                |
| P-143 | Reply, list of what it used, accessible name        | `Used for this reply`                                                      | keep                       |             |                |
| P-144 | Reply, what it used, a saved skill                  | `Saved skill: /{name}`                                                     | keep                       |             |                |
| P-145 | Reply, what it used, a skill                        | `Used skill: {name}`                                                       | keep                       |             |                |
| P-146 | Reply, what it used, a saved file                   | `Used file: {name}`                                                        | `Used saved file: {name}`  | Saved files |                |
| P-147 | Reply, waiting for the first words, accessible name | `Waiting for the model`                                                    | keep                       |             |                |
| P-148 | Reply, stopped                                      | `Stopped.`                                                                 | keep                       |             |                |
| P-149 | Reply, step limit reached                           | `Reached the step limit before finishing.`                                 | keep                       |             |                |
| P-150 | Reply, cut off at the token limit                   | `Cut off at the token limit. Raise it in the settings for longer replies.` | keep                       |             |                |
| P-151 | Reply, error, button                                | `Try again`                                                                | keep                       |             |                |

The page chip and the attachment chips carry an icon that is hidden from screen readers, so nothing says what the chip is (`icons.md`, section 6, problems 4 and 5). The proposed prefix is a visually hidden `Page: ` before the title. The chip looks the same.

### History.tsx

| ID    | Where                                               | Text now                            | Proposed                    | Rule     | Model reads it |
| ----- | --------------------------------------------------- | ----------------------------------- | --------------------------- | -------- | -------------- |
| P-152 | History view, no chats, text                        | `No saved conversations yet.`       | `No saved chats yet.`       | chat     |                |
| P-153 | History view, search box, accessible name           | `Search conversations`              | `Search chats`              | chat, W2 |                |
| P-154 | History view, search box, placeholder               | `Search conversations`              | `Search chats`              | chat, W2 |                |
| P-155 | History view, search with no match                  | `No conversations match “{query}”.` | `No chats match “{query}”.` | chat     |                |
| P-156 | History view, the open chat, badge                  | `Current`                           | keep                        |          |                |
| P-157 | History view, a chat that a shortcut ran, time line | `{time} · scheduled`                | keep                        |          |                |
| P-158 | History view, a chat with no first message, title   | `Untitled`                          | keep                        |          |                |
| P-159 | History view, delete button, accessible name        | `Delete “{title}”`                  | keep                        |          |                |
| P-160 | History view, delete button, tooltip                | `Delete`                            | keep                        |          |                |
| P-161 | History view, bottom button                         | `Clear history`                     | keep                        |          |                |

### history-groups.ts

| ID    | Where                                             | Text now    | Proposed | Rule | Model reads it |
| ----- | ------------------------------------------------- | ----------- | -------- | ---- | -------------- |
| P-162 | History view, group heading, chats from today     | `Today`     | keep     |      |                |
| P-163 | History view, group heading, chats from yesterday | `Yesterday` | keep     |      |                |
| P-164 | History view, group heading, older chats          | `Earlier`   | keep     |      |                |

### RunningTasks.tsx

| ID    | Where                                                            | Text now      | Proposed | Rule | Model reads it |
| ----- | ---------------------------------------------------------------- | ------------- | -------- | ---- | -------------- |
| P-165 | Top of the panel, tasks in other tabs, accessible name           | `Other tasks` | keep     |      |                |
| P-166 | Top of the panel, a task in another tab, state, running          | `working`     | keep     |      |                |
| P-167 | Top of the panel, a task in another tab, state, waiting          | `needs you`   | keep     |      |                |
| P-168 | Top of the panel, a task in another tab, button                  | `Show`        | keep     |      |                |
| P-169 | Top of the panel, a task in another tab, button, accessible name | `Show {task}` | keep     |      |                |

### Attachments.tsx

An attached file shows beside its name a line of details that is cut with an ellipsis at 320 px (`t_59a3d6d5`). The part a person must not miss goes first, so the cut takes what matters least. There is room for about 18 characters beside a 12 character name.

| ID    | Where                                                                                       | Text now                                                       | Proposed                                                      | Rule            | Model reads it |
| ----- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------- | --------------- | -------------- |
| P-170 | Above the message box, attached files, accessible name                                      | `Attached files`                                               | keep                                                          |                 |                |
| P-171 | Above the message box, an attached file, details                                            | `{size} · ~{tokens} tokens, {percent} of context`              | `{size} · ~{tokens} tokens · {percent} of context`            | W3              |                |
| P-172 | Above the message box, an attached file that was cut, details                               | `{size} · ~{tokens} tokens, {percent} of context · cut to fit` | `Cut to fit · {size} · ~{tokens} tokens`                      | W3              |                |
| P-173 | Above the message box, an image the model can't see, details                                | `{size} · won't be sent`                                       | `Won't be sent · {size}`                                      | W3              |                |
| P-174 | Above the message box, an attached file, kind (hidden icon)                                 | (none)                                                         | `Image`, `PDF` or `Text`, before the name                     | W2              |                |
| P-175 | Above the message box, an attached file, saved badge                                        | `Saved`                                                        | keep                                                          |                 |                |
| P-176 | Above the message box, an attached file, saved badge, tooltip                               | `In your saved files`                                          | keep                                                          |                 |                |
| P-177 | Above the message box, an attached file, save button                                        | `Save`                                                         | keep                                                          |                 |                |
| P-178 | Above the message box, an attached file, save button, accessible name                       | `Save {name} to my files`                                      | `Save {name} to Saved files`                                  | Saved files, W8 |                |
| P-179 | Above the message box, an attached file, save button, tooltip                               | `Save to my files, to use it again later`                      | `Save to Saved files`                                         | Saved files, W5 |                |
| P-180 | Above the message box, an attached file, remove button, accessible name                     | `Remove {name}`                                                | keep                                                          |                 |                |
| P-181 | Above the message box, an attached file, remove button, tooltip                             | `Remove`                                                       | keep                                                          |                 |                |
| P-182 | Above the message box, an error from reading a file that is not an attachment error         | `{message}`                                                    | `Eves couldn't read the file. ({message})`                    | W10             |                |
| P-183 | Above the message box, an error from adding a saved file                                    | `{message}`                                                    | `Eves couldn't attach the saved file. Try again. ({message})` | W10             |                |
| P-184 | Above the message box, an error from saving an attached file that is not a saved file error | `{message}`                                                    | `Eves couldn't save the file. Try again. ({message})`         | W10             |                |
| P-185 | Your message, attached files, accessible name                                               | `Attached files`                                               | keep                                                          |                 |                |
| P-186 | Your message, an attached file, tooltip                                                     | `{name}, {size}`                                               | keep                                                          |                 |                |
| P-187 | Your message, an attached file that was cut                                                 | `{name} · cut to fit`                                          | keep                                                          |                 |                |
| P-188 | Your message, an attached file that is no longer stored                                     | `{name} · not saved`                                           | `{name} · too large to store`                                 | Saved files     |                |
| P-189 | Your message, an attached file, kind (hidden icon)                                          | (none)                                                         | `Image`, `PDF` or `Text`, before the name                     | W2              |                |

The attachment details change order, not only words, so they need code. A file that was cut keeps the size and the token count after `Cut to fit` and drops the percentage, which the person can't act on at that length. A file that isn't sent says so first and shows its size after. A normal file keeps its three parts in the order they have today, so nothing important sits at the end.

On a sent message, `not saved` meant "too large to keep with the chat". That word is now taken by Saved files, where saving is something a person does on purpose.

### DemoDraft.tsx

| ID    | Where                                                         | Text now                                                                       | Proposed                                                  | Rule     | Model reads it |
| ----- | ------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------- | -------- | -------------- |
| P-190 | Recorded shortcut view, accessible name                       | `Recorded workflow`                                                            | `New shortcut`                                            | shortcut |                |
| P-191 | Recorded shortcut view, heading                               | `Recorded workflow`                                                            | `New shortcut`                                            | shortcut |                |
| P-192 | Recorded shortcut view, text under the heading                | `Check the steps, then save them as a shortcut to run again or on a schedule.` | keep                                                      |          |                |
| P-193 | Recorded shortcut view, first field, label                    | `Shortcut name`                                                                | keep                                                      |          |                |
| P-194 | Recorded shortcut view, first field, placeholder              | `weekly-order`                                                                 | keep                                                      |          |                |
| P-195 | Recorded shortcut view, second field, label                   | `Start page`                                                                   | keep                                                      |          |                |
| P-196 | Recorded shortcut view, third field, label                    | `Steps for the model`                                                          | keep                                                      |          |                |
| P-197 | Recorded shortcut view, third field, content                  | `{the steps, as described in the background part}`                             | keep                                                      |          | yes            |
| P-198 | Recorded shortcut view, an error that is not a shortcut error | `{message}`                                                                    | `Eves couldn't save the shortcut. Try again. ({message})` | W10      |                |
| P-199 | Recorded shortcut view, after saving                          | `Saved as /{name}. Schedule it in the settings.`                               | keep                                                      |          |                |
| P-200 | Recorded shortcut view, save button                           | `Save shortcut`                                                                | keep                                                      |          |                |
| P-201 | Recorded shortcut view, run button                            | `Run it now`                                                                   | `Run now`                                                 | W2       |                |
| P-202 | Recorded shortcut view, close button after saving             | `Close`                                                                        | keep                                                      |          |                |
| P-203 | Recorded shortcut view, close button before saving            | `Discard`                                                                      | keep                                                      |          |                |

The record button, the view and the glossary now say shortcut from start to finish (`icons.md`, section 6, problem 6): `Record a shortcut`, `New shortcut`, `Save shortcut`, `Saved as /{name}`. The view is named `New shortcut` because `Recorded shortcut` reads as one that is already saved.

The settings page calls the same action `Run now`.

### SavedFiles.tsx

This view is shown in the side panel and in the settings. One row here applies to both.

| ID    | Where                                                                                  | Text now                                                                                                                                                             | Proposed                                                                                       | Rule            | Model reads it |
| ----- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------- | -------------- |
| P-204 | Saved files, upload button                                                             | `Upload files`                                                                                                                                                       | `Save files`                                                                                   | Saved files     |                |
| P-205 | Saved files, file picker behind the button (hidden, not reachable)                     | `Files to save`                                                                                                                                                      | keep                                                                                           |                 |                |
| P-206 | Saved files, total, while saving                                                       | `Saving…`                                                                                                                                                            | keep                                                                                           |                 |                |
| P-207 | Saved files, total, one file                                                           | `1 file, {size} of {max}`                                                                                                                                            | keep                                                                                           |                 |                |
| P-208 | Saved files, total, other counts                                                       | `{n} files, {size} of {max}`                                                                                                                                         | keep                                                                                           |                 |                |
| P-209 | Saved files, no files                                                                  | `Files you save here stay in this browser. Type @ in a message to send one, or pin one so the model can read it when it is relevant. Drop files here or use Upload.` | `Files you save here stay in this browser. Drop files here or use Save files.`                 | W4, Saved files |                |
| P-210 | Saved files, under the upload button, when there are files (new)                       | (none)                                                                                                                                                               | `Type @ in a message to attach a file, or pin it so the model can read it when it's relevant.` | W4, W8          |                |
| P-211 | Saved files, list, accessible name                                                     | `Saved files`                                                                                                                                                        | keep                                                                                           |                 |                |
| P-212 | Saved files, a file, kind, size and date                                               | `{PDF, Image or Text} · {size} · added {date}`                                                                                                                       | keep                                                                                           |                 |                |
| P-213 | Saved files, a file, rename field, accessible name                                     | `New name for {name}`                                                                                                                                                | keep                                                                                           |                 |                |
| P-214 | Saved files, a file, pin button                                                        | `Pin`                                                                                                                                                                | keep                                                                                           |                 |                |
| P-215 | Saved files, a pinned file, pin button                                                 | `Pinned`                                                                                                                                                             | keep                                                                                           |                 |                |
| P-216 | Saved files, a file, pin button, accessible name                                       | `Pin {name}`                                                                                                                                                         | keep                                                                                           |                 |                |
| P-217 | Saved files, a file, pin button, tooltip                                               | `Pin it, so the model can read it when it is relevant`                                                                                                               | `Pin file`                                                                                     | W5              |                |
| P-218 | Saved files, a pinned file, pin button, tooltip                                        | `Pinned: the model sees its name and description and can read it`                                                                                                    | `Pin file`                                                                                     | W5              |                |
| P-219 | Saved files, a pinned file, description field, label                                   | `What the model sees about it`                                                                                                                                       | keep                                                                                           |                 |                |
| P-220 | Saved files, a file, preview button                                                    | `Preview`                                                                                                                                                            | keep                                                                                           |                 |                |
| P-221 | Saved files, a file, preview button, accessible name                                   | `Preview {name}`                                                                                                                                                     | keep                                                                                           |                 |                |
| P-222 | Saved files, a file, rename button                                                     | `Rename`                                                                                                                                                             | keep                                                                                           |                 |                |
| P-223 | Saved files, a file, rename button, accessible name                                    | `Rename {name}`                                                                                                                                                      | keep                                                                                           |                 |                |
| P-224 | Saved files, a file, download button                                                   | `Download`                                                                                                                                                           | keep                                                                                           |                 |                |
| P-225 | Saved files, a file, download button, accessible name                                  | `Download {name}`                                                                                                                                                    | keep                                                                                           |                 |                |
| P-226 | Saved files, a file, delete button                                                     | `Delete`                                                                                                                                                             | keep                                                                                           |                 |                |
| P-227 | Saved files, a file, delete button, accessible name                                    | `Delete {name}`                                                                                                                                                      | keep                                                                                           |                 |                |
| P-228 | Saved files, an image preview, alt text                                                | `{name}`                                                                                                                                                             | keep                                                                                           |                 |                |
| P-229 | Saved files, a text preview, when it is cut                                            | `… {n} more characters`                                                                                                                                              | keep                                                                                           |                 |                |
| P-230 | Saved files, a file, an error that is not an attachment or saved file error, on rename | `{message}`                                                                                                                                                          | `Eves couldn't rename the file. Try again. ({message})`                                        | W10             |                |
| P-231 | Saved files, an error that is not an attachment or saved file error, on upload         | `{message}`                                                                                                                                                          | `Eves couldn't save the file. Try again. ({message})`                                          | W10             |                |

The tooltip of `Pin` doesn't explain the feature any more (W5, and `wording.md`, Tooltips). The meaning of Pin moves to the new line under the upload button, which a person sees whether the list is empty or not. The settings page shows the same view, so it gets the line too.

The pinned file's tooltip drops the sentence about what the model sees. The label `What the model sees about it` under the file says it, and `Pinned` is the state.

## The text the background produces

### targets.ts: how an element is described

The label is built once and goes to the person (in the prompt and the step) and to the model (in the tool result). The proposed text is what the person reads. The model keeps the ref, because it needs it for the next call. See "Changes that need code".

| ID    | Where                                    | Text now                        | Proposed     | Rule | Model reads it |
| ----- | ---------------------------------------- | ------------------------------- | ------------ | ---- | -------------- |
| B-001 | Element, found by ref, with a name       | `[{ref}] {role} "{name}"`       | `"{name}"`   | W1   | yes            |
| B-002 | Element, found by ref, with no name      | `[{ref}] {role}`                | `the {role}` | W1   | yes            |
| B-003 | Element, found by position, with a name  | `{role} "{name}" at ({x}, {y})` | `"{name}"`   | W1   | yes            |
| B-004 | Element, found by position, with no name | `{role} at ({x}, {y})`          | `the {role}` | W1   | yes            |
| B-005 | Position with no element                 | `the page at ({x}, {y})`        | `the page`   | W1   | yes            |

`{role}` here is the role in plain words, as the person sees the control: `button`, `link`, `text field`, `search field`, `drop-down`, `checkbox`. See "Changes that need code".

### authorize.ts

| ID    | Where                                              | Text now                     | Proposed | Rule | Model reads it |
| ----- | -------------------------------------------------- | ---------------------------- | -------- | ---- | -------------- |
| B-006 | Step details, the tab was closed before a tool ran | `Tab {id} no longer exists.` | keep     |      | yes            |

### batch.ts

| ID    | Where                                         | Text now          | Proposed                | Rule | Model reads it |
| ----- | --------------------------------------------- | ----------------- | ----------------------- | ---- | -------------- |
| B-007 | Step summary, several actions, one done       | `1 action(s)`     | `1 action`              | W1   |                |
| B-008 | Step summary, several actions, done           | `{n} action(s)`   | `{n} actions`           | W1   |                |
| B-009 | Step summary, several actions, stopped at one | `stopped at {n}.` | `stopped at action {n}` | W1   |                |

### click.ts

| ID    | Where                                     | Text now        | Proposed        | Rule | Model reads it |
| ----- | ----------------------------------------- | --------------- | --------------- | ---- | -------------- |
| B-010 | Approval prompt, the action line, a click | `Click {label}` | `Click {label}` | W1   | yes            |
| B-011 | Step summary, a click                     | `{label}`       | `{label}`       | W1   | yes            |

Both rows take their text from the label rows above. With a name, the prompt reads `Click "Send message"`. Without one, it reads `Click the button`.

### devtools.ts

| ID    | Where                                                                  | Text now                | Proposed       | Rule | Model reads it |
| ----- | ---------------------------------------------------------------------- | ----------------------- | -------------- | ---- | -------------- |
| B-012 | Approval request, read the console (never shown: reads don't ask)      | `Read the console`      | keep           |      |                |
| B-013 | Step summary, console, one message                                     | `1 message(s)`          | `1 message`    | W1   |                |
| B-014 | Step summary, console                                                  | `{n} message(s)`        | `{n} messages` | W1   |                |
| B-015 | Approval request, read network requests (never shown: reads don't ask) | `Read network requests` | keep           |      |                |
| B-016 | Step summary, network, one request                                     | `1 request(s)`          | `1 request`    | W1   |                |
| B-017 | Step summary, network                                                  | `{n} request(s)`        | `{n} requests` | W1   |                |

### drag.ts

| ID    | Where                                    | Text now              | Proposed              | Rule | Model reads it |
| ----- | ---------------------------------------- | --------------------- | --------------------- | ---- | -------------- |
| B-018 | Approval prompt, the action line, a drag | `Drag {from} to {to}` | `Drag {from} to {to}` | W1   | yes            |
| B-019 | Step summary, a drag                     | `{from} → {to}`       | `{from} → {to}`       | W1   | yes            |

The two labels come from the label rows. `Drag "Card" to "Done"` reads well; `Drag the page to the page` doesn't happen, because a drag needs two elements.

### find.ts

| ID    | Where                                                            | Text now          | Proposed  | Rule | Model reads it |
| ----- | ---------------------------------------------------------------- | ----------------- | --------- | ---- | -------------- |
| B-020 | Approval request, search the page (never shown: reads don't ask) | `Search the page` | keep      |      |                |
| B-021 | Step summary, a find, no match                                   | `No matches`      | keep      |      |                |
| B-022 | Step summary, a find, one match                                  | `1 matches`       | `1 match` | W1   |                |
| B-023 | Step summary, a find                                             | `{n} matches`     | keep      |      |                |

### form-input.ts

| ID    | Where                                                        | Text now                               | Proposed                       | Rule | Model reads it |
| ----- | ------------------------------------------------------------ | -------------------------------------- | ------------------------------ | ---- | -------------- |
| B-024 | Approval prompt, the action line, set a text field or a menu | `Set [{ref}] "{name}" to "{value}"`    | `Set "{name}" to "{value}"`    | W1   | yes            |
| B-025 | Approval prompt, the action line, set a field with no name   | `Set [{ref}] {role} to "{value}"`      | `Set the {role} to "{value}"`  | W1   | yes            |
| B-026 | Approval prompt, the action line, a password field           | `Set [{ref}] "{name}" to (hidden)`     | `Set "{name}" to (hidden)`     | W1   | yes            |
| B-027 | Approval prompt, the action line, tick a box                 | `Set [{ref}] "{name}" to true`         | `Check "{name}"`               | W7   | yes            |
| B-028 | Approval prompt, the action line, untick a box               | `Set [{ref}] "{name}" to false`        | `Uncheck "{name}"`             | W7   | yes            |
| B-029 | Step summary, a menu choice                                  | `[{ref}] "{name}" selected "{option}"` | `"{name}" selected "{option}"` | W1   | yes            |
| B-030 | Step summary, a box ticked                                   | `[{ref}] "{name}" checked`             | `"{name}" checked`             | W1   | yes            |
| B-031 | Step summary, a box unticked                                 | `[{ref}] "{name}" unchecked`           | `"{name}" unchecked`           | W1   | yes            |
| B-032 | Step summary, a text field filled in                         | `[{ref}] "{name}" set`                 | `"{name}" set`                 | W1   | yes            |

### get-page-text.ts

| ID    | Where                                                               | Text now                                 | Proposed                              | Rule | Model reads it |
| ----- | ------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------- | ---- | -------------- |
| B-033 | Approval request, read the page text (never shown: reads don't ask) | `Read the page text`                     | keep                                  |      |                |
| B-034 | Step summary, one character                                         | `1 characters from {title or address}`   | `1 character from {title or address}` | W1   |                |
| B-035 | Step summary                                                        | `{n} characters from {title or address}` | keep                                  |      |                |

### gif.ts

| ID    | Where                              | Text now      | Proposed            | Rule | Model reads it |
| ----- | ---------------------------------- | ------------- | ------------------- | ---- | -------------- |
| B-036 | Step summary, recording started    | `started`     | keep                |      |                |
| B-037 | Step summary, already recording    | `recording`   | `already recording` | W10  |                |
| B-038 | Step summary, nothing was recorded | `empty`       | `nothing recorded`  | W10  |                |
| B-039 | Step summary, recording saved      | `{file name}` | keep                |      |                |

### hover.ts

| ID    | Where                                                  | Text now  | Proposed  | Rule | Model reads it |
| ----- | ------------------------------------------------------ | --------- | --------- | ---- | -------------- |
| B-040 | Approval request, hover (never shown: reads don't ask) | `Hover`   | keep      |      |                |
| B-041 | Step summary, a hover                                  | `{label}` | `{label}` | W1   | yes            |

### javascript.ts

| ID    | Where                                      | Text now                                           | Proposed | Rule | Model reads it |
| ----- | ------------------------------------------ | -------------------------------------------------- | -------- | ---- | -------------- |
| B-042 | Approval prompt, the action line, a script | `Run this script:\n{code, first 1,500 characters}` | keep     |      |                |
| B-043 | Step summary, a script                     | `{first line of the result, 80 characters}`        | keep     |      |                |

### key.ts

| ID    | Where                                                              | Text now                          | Proposed                     | Rule | Model reads it |
| ----- | ------------------------------------------------------------------ | --------------------------------- | ---------------------------- | ---- | -------------- |
| B-044 | Approval prompt, the action line, keys pressed in a named field    | `Press {keys} in {role} "{name}"` | `Press {keys} in "{name}"`   | W1   | yes            |
| B-045 | Approval prompt, the action line, keys pressed in an unnamed field | `Press {keys} in {role}`          | `Press {keys} in the {role}` | W1   | yes            |
| B-046 | Approval prompt, the action line, keys with no focus               | `Press {keys}`                    | keep                         |      |                |
| B-047 | Step summary, keys                                                 | `{keys}`                          | keep                         |      |                |

### navigate.ts

| ID    | Where                                                                | Text now                                | Proposed | Rule | Model reads it |
| ----- | -------------------------------------------------------------------- | --------------------------------------- | -------- | ---- | -------------- |
| B-048 | Approval request, go to a page (never shown: navigation doesn't ask) | `Go to {address}`                       | keep     |      |                |
| B-049 | Step summary, a go to                                                | `{address of the page after it loaded}` | keep     |      |                |

### propose-plan.ts

| ID    | Where                                   | Text now             | Proposed          | Rule | Model reads it |
| ----- | --------------------------------------- | -------------------- | ----------------- | ---- | -------------- |
| B-050 | Step summary, a plan approved, one step | `1 steps approved`   | `1 step approved` | W1   |                |
| B-051 | Step summary, a plan approved           | `{n} steps approved` | keep              |      |                |

### read-page.ts

| ID    | Where                                                          | Text now                             | Proposed                          | Rule | Model reads it |
| ----- | -------------------------------------------------------------- | ------------------------------------ | --------------------------------- | ---- | -------------- |
| B-052 | Approval request, read the page (never shown: reads don't ask) | `Read the page`                      | keep                              |      |                |
| B-053 | Step summary, one element                                      | `1 elements on {title or address}`   | `1 element on {title or address}` | W1   |                |
| B-054 | Step summary                                                   | `{n} elements on {title or address}` | keep                              |      |                |

### resize-window.ts

| ID    | Where                  | Text now           | Proposed | Rule | Model reads it |
| ----- | ---------------------- | ------------------ | -------- | ---- | -------------- |
| B-055 | Step summary, a resize | `{width}x{height}` | keep     |      |                |

The size is what a person wants to see after `Resize the window`. The screenshot summary is not: a person can't act on its size.

### screenshot.ts

| ID    | Where                                                       | Text now                      | Proposed     | Rule | Model reads it |
| ----- | ----------------------------------------------------------- | ----------------------------- | ------------ | ---- | -------------- |
| B-056 | Approval request, screenshot (never shown: reads don't ask) | `Take a screenshot`           | keep         |      |                |
| B-057 | Step summary, a screenshot                                  | `{width}x{height}`            | (no summary) | W1   |                |
| B-058 | Approval request, zoom (never shown: reads don't ask)       | `Zoom into the screen`        | keep         |      |                |
| B-059 | Step summary, a zoom                                        | `({x}, {y}) {width}x{height}` | (no summary) | W1   |                |

### scroll.ts

| ID    | Where                                                         | Text now               | Proposed           | Rule | Model reads it |
| ----- | ------------------------------------------------------------- | ---------------------- | ------------------ | ---- | -------------- |
| B-060 | Approval request, scroll (never shown: scrolling doesn't ask) | `Scroll {direction}`   | keep               |      |                |
| B-061 | Step summary, one screen                                      | `{direction} 1`        | `1 screen`         | W1   |                |
| B-062 | Step summary, other amounts                                   | `{direction} {amount}` | `{amount} screens` | W1   |                |

The step title already says the direction (`Scroll down`), so the summary gives only how far.

### tabs.ts

| ID    | Where                                                                            | Text now         | Proposed             | Rule | Model reads it |
| ----- | -------------------------------------------------------------------------------- | ---------------- | -------------------- | ---- | -------------- |
| B-063 | Step summary, list tabs, one tab                                                 | `1 tabs`         | `1 tab`              | W1   |                |
| B-064 | Step summary, list tabs                                                          | `{n} tabs`       | keep                 |      |                |
| B-065 | Approval request, open a page in a new tab (never shown: navigation doesn't ask) | `Open {address}` | keep                 |      |                |
| B-066 | Step summary, open a tab with an address                                         | `{address}`      | keep                 |      |                |
| B-067 | Step summary, open a tab with no address                                         | `New tab`        | keep                 |      |                |
| B-068 | Step summary, switch tab                                                         | `tab {id}`       | `{title of the tab}` | W1   |                |

### type.ts

| ID    | Where                                                                         | Text now                               | Proposed                        | Rule | Model reads it |
| ----- | ----------------------------------------------------------------------------- | -------------------------------------- | ------------------------------- | ---- | -------------- |
| B-069 | Approval prompt, the action line, typing into a named field                   | `Type "{text}" into [{ref}] "{name}"`  | `Type "{text}" into "{name}"`   | W1   | yes            |
| B-070 | Approval prompt, the action line, typing into an unnamed field                | `Type "{text}" into [{ref}] {role}`    | `Type "{text}" into the {role}` | W1   | yes            |
| B-071 | Approval prompt, the action line, typing where the focus is, a named field    | `Type "{text}" into {role} "{name}"`   | `Type "{text}" into "{name}"`   | W1   | yes            |
| B-072 | Approval prompt, the action line, typing where the focus is, an unnamed field | `Type "{text}" into {role}`            | `Type "{text}" into the {role}` | W1   | yes            |
| B-073 | Approval prompt, the action line, typing with nothing focused                 | `Type "{text}" into the focused field` | keep                            |      | yes            |
| B-074 | Approval prompt, the action line, typing into a password field                | `Type (hidden) into {label}`           | `Type (hidden) into "{name}"`   | W1   | yes            |
| B-075 | Step summary, typing                                                          | `"{text}" → {label}`                   | `"{text}" → {label}`            | W1   | yes            |

Only the first 60 characters of the text show in the prompt and the summary. The password rows hide all of it.

### upload.ts

| ID    | Where                                                             | Text now                                                      | Proposed                                                | Rule      | Model reads it |
| ----- | ----------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- | --------- | -------------- |
| B-076 | Approval prompt, the action line, an upload                       | `Upload "{file}" ({size}, from {source}) to [{ref}] "{name}"` | `Upload "{file}" ({size}, from {source}) to "{name}"`   | W1        | yes            |
| B-077 | Approval prompt, the action line, an upload to an unnamed control | `Upload "{file}" ({size}, from {source}) to [{ref}] {role}`   | `Upload "{file}" ({size}, from {source}) to the {role}` | W1        | yes            |
| B-078 | Approval prompt, the action line, a file from Saved files         | `from your saved files`                                       | keep                                                    |           |                |
| B-079 | Approval prompt, the action line, a file you attached             | `from a file you attached`                                    | keep                                                    |           |                |
| B-080 | Approval prompt, the action line, text the model wrote            | `from text you wrote`                                         | `from text Eves wrote`                                  | Eves acts |                |
| B-081 | Approval prompt, the action line, a screenshot                    | `from a screenshot of the tab`                                | keep                                                    |           |                |
| B-082 | Approval prompt, the action line, a download                      | `from {address}`                                              | keep                                                    |           |                |
| B-083 | Step summary, an upload                                           | `{file} → [{ref}] "{name}"`                                   | `{file} → "{name}"`                                     | W1        | yes            |

### risk.ts

The reason completes `This {reason}.` under the action line. None of these reach the model, except that a notification repeats the same text.

| ID    | Where                                                     | Text now                                                     | Proposed                                                   | Rule | Model reads it |
| ----- | --------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- | ---- | -------------- |
| B-084 | Approval prompt, risk line, a file is uploaded            | `This sends a file to the site.`                             | keep                                                       |      |                |
| B-085 | Approval prompt, risk line, a password or card field      | `This enters sensitive information into "{name}".`           | keep                                                       |      |                |
| B-086 | Approval prompt, risk line, a password field with no name | `This enters sensitive information into "a password field".` | `This enters sensitive information into a password field.` | W9   |                |
| B-087 | Approval prompt, risk line, buy or pay                    | `This spends money.`                                         | keep                                                       |      |                |
| B-088 | Approval prompt, risk line, subscribe or upgrade          | `This may start a paid subscription.`                        | keep                                                       |      |                |
| B-089 | Approval prompt, risk line, transfer money                | `This moves money.`                                          | keep                                                       |      |                |
| B-090 | Approval prompt, risk line, delete or cancel              | `This deletes or cancels something.`                         | keep                                                       |      |                |
| B-091 | Approval prompt, risk line, send or publish               | `This sends or publishes something.`                         | keep                                                       |      |                |
| B-092 | Approval prompt, risk line, sign or accept                | `This agrees to terms.`                                      | keep                                                       |      |                |
| B-093 | Approval prompt, risk line, a checkout or payment page    | `This acts on a checkout or payment page.`                   | keep                                                       |      |                |

### notify.ts

| ID    | Where                                                   | Text now                          | Proposed                        | Rule | Model reads it |
| ----- | ------------------------------------------------------- | --------------------------------- | ------------------------------- | ---- | -------------- |
| B-094 | Notification asking about a plan, title                 | `Eves: approve this plan?`        | keep                            |      |                |
| B-095 | Notification asking about a plan, text                  | `{n}. {step}` (one line per step) | keep                            |      |                |
| B-096 | Notification asking about a plan, first button          | `Approve plan`                    | keep                            |      |                |
| B-097 | Notification asking about an action, title              | `Eves: allow on {site}?`          | keep                            |      |                |
| B-098 | Notification asking about an action, text               | `{action line}\nThis {risk}.`     | keep                            |      |                |
| B-099 | Notification asking about an action, first button       | `Allow once`                      | keep                            |      |                |
| B-100 | Notification asking, second button                      | `Deny`                            | keep                            |      |                |
| B-101 | Notification, a task finished in the panel's tab, title | `Eves finished the task`          | keep                            |      |                |
| B-102 | Notification, a task did not finish, title              | `Eves could not finish the task`  | `Eves couldn't finish the task` | W8   |                |
| B-103 | Notification, a task finished with no text              | `Finished.`                       | keep                            |      |                |

The text of an action notification is the action line, so it takes the changes in the tool rows above.

### indicator.ts

| ID    | Where                                       | Text now                                     | Proposed | Rule | Model reads it |
| ----- | ------------------------------------------- | -------------------------------------------- | -------- | ---- | -------------- |
| B-104 | On the page while Eves works, badge         | `Eves is working in this tab`                | keep     |      |                |
| B-105 | On the page while Eves works on Auto, badge | `Eves is working in this tab without asking` | keep     |      |                |
| B-106 | On the page while Eves works, badge, button | `Stop`                                       | keep     |      |                |

### attention.ts

| ID    | Where                                               | Text now                         | Proposed                 | Rule      | Model reads it |
| ----- | --------------------------------------------------- | -------------------------------- | ------------------------ | --------- | -------------- |
| B-107 | Tab group title, a task that has no name yet        | `Eves`                           | keep                     |           |                |
| B-108 | Tab group title, a task is working                  | `{task}`                         | keep                     |           |                |
| B-109 | Tab group title, a task waits for an answer         | `{task} · needs you`             | keep                     |           |                |
| B-110 | Tab group title, a task is done                     | `{task} · done`                  | keep                     |           |                |
| B-111 | Tab group title, a task failed                      | `{task} · failed`                | keep                     |           |                |
| B-112 | Tab group title, a task was stopped                 | `{task} · stopped`               | keep                     |           |                |
| B-113 | Tab group title, a task started from a shortcut     | `Eves /{name}`                   | keep                     |           |                |
| B-114 | Toolbar button, tooltip, a task waits for an answer | `Eves: a task needs your answer` | `Eves: a task needs you` | needs you |                |
| B-115 | Toolbar button, tooltip, nothing waits              | `Open Eves`                      | keep                     |           |                |
| B-116 | Toolbar button, badge, a task waits for an answer   | `!`                              | keep                     |           |                |

The task name is the request without its filler and cut at 28 characters, as `taskGroupTitle` builds it.

### schedule.ts

| ID    | Where                                        | Text now                                      | Proposed              | Rule | Model reads it |
| ----- | -------------------------------------------- | --------------------------------------------- | --------------------- | ---- | -------------- |
| B-117 | Shortcut schedule, every day                 | `Every day at {time}`                         | keep                  |      |                |
| B-118 | Shortcut schedule, weekdays                  | `Weekdays at {time}`                          | keep                  |      |                |
| B-119 | Shortcut schedule, some days                 | `{Mon, Wed} at {time}`                        | keep                  |      |                |
| B-120 | Shortcut schedule, all seven days            | `Sun, Mon, Tue, Wed, Thu, Fri, Sat at {time}` | `Every day at {time}` | W3   |                |
| B-121 | Shortcut schedule, every hour                | `Every hour`                                  | keep                  |      |                |
| B-122 | Shortcut schedule, every few hours           | `Every {n} hours`                             | keep                  |      |                |
| B-123 | Shortcut schedule, a time that can't be read | `Enter a time like 08:30.`                    | keep                  |      |                |
| B-124 | Shortcut schedule, no day chosen             | `Choose at least one day.`                    | keep                  |      |                |
| B-125 | Shortcut schedule, no interval chosen        | `Choose how often it runs.`                   | keep                  |      |                |

### Errors: ShortcutError (storage/shortcuts.ts)

| ID    | Where                                                  | Text now                                                               | Proposed                                    | Rule | Model reads it |
| ----- | ------------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------- | ---- | -------------- |
| B-126 | Save a shortcut, no name                               | `Give the shortcut a name, like "standup".`                            | keep                                        |      |                |
| B-127 | Save a shortcut, no prompt                             | `The shortcut needs a prompt.`                                         | keep                                        |      |                |
| B-128 | Save a shortcut, a start page that isn't a web address | `The start page must be a full web address, like https://example.com.` | keep                                        |      |                |
| B-129 | Save a shortcut, the name is taken by a shortcut       | `There is already a shortcut named /{name}.`                           | `There's already a shortcut named /{name}.` | W8   |                |
| B-130 | Save a shortcut, the name is taken by a skill          | `/{name} is already a skill. Shortcuts and skills share names.`        | keep                                        |      |                |

### Errors: SkillError (storage/skills.ts)

The save skill tool turns these into tool errors, so the model reads them too.

| ID    | Where                                           | Text now                                                                | Proposed                                                           | Rule | Model reads it |
| ----- | ----------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------ | ---- | -------------- |
| B-131 | Save a skill, no name                           | `Give the skill a name, like "expense-form".`                           | keep                                                               |      | yes            |
| B-132 | Save a skill, no description                    | `Add a one-line description, so you and the model know when to use it.` | keep                                                               |      | yes            |
| B-133 | Save a skill, a description that is too long    | `Keep the description under {n} characters.`                            | keep                                                               |      | yes            |
| B-134 | Save a skill, no instructions                   | `The skill needs instructions.`                                         | keep                                                               |      | yes            |
| B-135 | Save a skill, instructions that are too long    | `Keep the instructions under {n} KB.`                                   | keep                                                               |      | yes            |
| B-136 | Save a skill, reference files that are too long | `Reference files can add up to {n} KB per skill.`                       | keep                                                               |      | yes            |
| B-137 | Save a skill, the name is taken by a skill      | `There is already a skill named /{name}.`                               | `There's already a skill named /{name}.`                           | W8   | yes            |
| B-138 | Save a skill, the name is taken by a shortcut   | `/{name} is already a shortcut. Skills and shortcuts share names.`      | `/{name} is already a shortcut. Shortcuts and skills share names.` | W2   | yes            |

### Errors: SavedFileError (storage/files.ts)

| ID    | Where                                           | Text now                                                              | Proposed                                                | Rule   | Model reads it |
| ----- | ----------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------- | ------ | -------------- |
| B-139 | Save a file, bigger than the limit for one file | `{name} is larger than 10 MB, the most a saved file can be.`          | keep                                                    |        |                |
| B-140 | Save a file, nothing to save                    | `{name} can't be saved: its contents are not at hand.`                | `{name} can't be saved. Its contents aren't available.` | W6, W8 |                |
| B-141 | Save a file, Saved files is full                | `Your saved files are at the 200 MB limit. Delete some to make room.` | keep                                                    |        |                |
| B-142 | Attach a saved file that has gone               | `{name} is missing from your saved files.`                            | keep                                                    |        |                |
| B-143 | Rename a saved file, no name                    | `A file needs a name.`                                                | keep                                                    |        |                |

### Errors: AttachmentError (files/read.ts)

| ID    | Where                                            | Text now                                                                                                      | Proposed                                                                          | Rule    | Model reads it |
| ----- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------- | -------------- |
| B-144 | Attach an image that can't be opened             | `{name} is not an image Eves can read.`                                                                       | keep                                                                              |         |                |
| B-145 | Attach an image that can't be prepared           | `Could not prepare {name}.`                                                                                   | `Eves couldn't prepare {name}. Try again.`                                        | W8, W10 |                |
| B-146 | Attach a file of a kind Eves can't read          | `{name} is not a type Eves can read. Attach images, PDFs, or text files such as Markdown, CSV, JSON or code.` | keep                                                                              |         |                |
| B-147 | Attach a file that is too big                    | `{name} is {size}; files can be up to {max}.`                                                                 | `{name} is {size}. Files can be up to {max}.`                                     | W6      |                |
| B-148 | Attach a text file that looks like a binary file | `{name} does not look like a text file.`                                                                      | `{name} doesn't look like a text file.`                                           | W8      |                |
| B-149 | Attach a PDF that can't be read                  | `Could not read {name}.`                                                                                      | `Eves couldn't read {name}.`                                                      | W8, W7  |                |
| B-150 | Attach a PDF that is locked                      | `Could not read {name}. It is locked.`                                                                        | `Eves couldn't read {name}. It's locked.`                                         | W8, W7  |                |
| B-151 | Attach a PDF with no text                        | `{name} has no text to read; it may be scanned pages, which Eves can't read yet.`                             | `{name} has no text to read. It may be scanned pages, which Eves can't read yet.` | W6      |                |

### Errors: SkillFormatError (skills/format.ts)

| ID    | Where                                          | Text now                                                                         | Proposed | Rule | Model reads it |
| ----- | ---------------------------------------------- | -------------------------------------------------------------------------------- | -------- | ---- | -------------- |
| B-152 | Import a skill, no header                      | `The skill file needs a header between --- lines with a name and a description.` | keep     |      |                |
| B-153 | Import a skill, no name                        | `The skill header has no name.`                                                  | keep     |      |                |
| B-154 | Import a skill, no description                 | `The skill "{name}" has no description.`                                         | keep     |      |                |
| B-155 | Import a skill, no instructions                | `The skill "{name}" has no instructions.`                                        | keep     |      |                |
| B-156 | Import a folder with no skill file             | `No SKILL.md found. A skill is a folder with a SKILL.md in it.`                  | keep     |      |                |
| B-157 | Import a folder with two skill files           | `Found more than one SKILL.md. Import one skill at a time.`                      | keep     |      |                |
| B-158 | Import a skill whose instructions are too long | `The instructions are longer than {n} KB.`                                       | keep     |      |                |

### Errors: ZipError (skills/zip.ts)

| ID    | Where                                                | Text now                                     | Proposed | Rule | Model reads it |
| ----- | ---------------------------------------------------- | -------------------------------------------- | -------- | ---- | -------------- |
| B-159 | Import a zip, a file inside is too large once opened | `A file in the zip is too large.`            | keep     |      |                |
| B-160 | Import a zip that isn't a zip                        | `This is not a zip file.`                    | keep     |      |                |
| B-161 | Import a zip with too many files                     | `The zip has too many files.`                | keep     |      |                |
| B-162 | Import a zip that is damaged                         | `The zip file is damaged.`                   | keep     |      |                |
| B-163 | Import a zip with a file that is too large           | `{path} is too large.`                       | keep     |      |                |
| B-164 | Import a zip with a compression Eves can't read      | `{path} uses a compression Eves can't read.` | keep     |      |                |

### Errors: ProviderError (providers/openai.ts)

The server's own detail goes at the end, after the code, so a person who runs their own server can debug from it (W10). With no detail, the parentheses hold only the code.

| ID    | Where                                                                      | Text now                                                                                                                                       | Proposed                                                                                                                                       | Rule                    | Model reads it |
| ----- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------- |
| B-165 | Reply, the server can't be reached                                         | `Could not reach {server}. Check the URL and that the server is running. ({message})`                                                          | `Eves couldn't reach {server}. Check the server address and that the server is running. ({message})`                                           | W8, W10, server address |                |
| B-166 | Reply, the request was stopped (the reply shows `Stopped.`, not this text) | `Request stopped.`                                                                                                                             | keep                                                                                                                                           |                         |                |
| B-167 | Reply, 401, with the server's detail                                       | `The server rejected the API key (401): {detail}`                                                                                              | `The server didn't accept the API key. Check the key in settings. (401: {detail})`                                                             | W10, server             |                |
| B-168 | Reply, 401, no detail                                                      | `The server rejected the API key (401)`                                                                                                        | `The server didn't accept the API key. Check the key in settings. (401)`                                                                       | W10, server             |                |
| B-169 | Reply, 403, with the server's detail                                       | `The server refused the request (403): {detail}. If this is Ollama, check that requests from the extension reach it without an Origin header.` | `The server refused the request. If this is Ollama, check that requests from the extension reach it without an Origin header. (403: {detail})` | W10, server             |                |
| B-170 | Reply, 403, no detail                                                      | `The server refused the request (403). If this is Ollama, check that requests from the extension reach it without an Origin header.`           | `The server refused the request. If this is Ollama, check that requests from the extension reach it without an Origin header. (403)`           | W10, server             |                |
| B-171 | Reply, 404, with the server's detail                                       | `Not found (404): {detail}`                                                                                                                    | `The server didn't find the model or the address. Check both in settings. (404: {detail})`                                                     | W10, server address     |                |
| B-172 | Reply, 404, no detail                                                      | `Not found (404)`                                                                                                                              | `The server didn't find the model or the address. Check both in settings. (404)`                                                               | W10, server address     |                |
| B-173 | Reply, the server failed, with the server's detail                         | `The server failed ({status}): {detail}`                                                                                                       | `The server failed. Try again, or check the server's log. ({status}: {detail})`                                                                | W10, server             |                |
| B-174 | Reply, the server failed, no detail                                        | `The server failed ({status})`                                                                                                                 | `The server failed. Try again, or check the server's log. ({status})`                                                                          | W10, server             |                |
| B-175 | Reply, the server rejected another request, with the server's detail       | `The server rejected the request ({status}): {detail}`                                                                                         | `The server didn't accept the request. ({status}: {detail})`                                                                                   | W10, server             |                |
| B-176 | Reply, the server rejected another request, no detail                      | `The server rejected the request ({status})`                                                                                                   | `The server didn't accept the request. ({status})`                                                                                             | W10, server             |                |
| B-177 | Model picker, the model list has an unexpected shape                       | `The model list was not in the expected format.`                                                                                               | `The server's model list isn't in the format Eves expects. Check that the server address is for an OpenAI-compatible server.`                  | W8, W10, server address |                |
| B-178 | Reply, the server sent nothing                                             | `The server sent an empty response.`                                                                                                           | keep                                                                                                                                           |                         |                |
| B-179 | Reply, a piece of the server's reply can't be read                         | `The server sent a malformed stream chunk.`                                                                                                    | `Eves couldn't read part of the server's reply. Try again.`                                                                                    | W10                     |                |

### Errors: a task can't start or ends badly (browser/agent-runner.ts, agent/chat.ts, browser/chat-port.ts)

| ID    | Where                                                                | Text now                                                                                                            | Proposed                                                                                                                          | Rule    | Model reads it |
| ----- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------- |
| B-180 | Reply, no server or model chosen                                     | `Choose a server and a model in the settings first.`                                                                | keep                                                                                                                              |         |                |
| B-181 | Reply, the most tasks at once are running, one allowed               | `Eves is already running 1 task, the most at once (Settings, Browse mode). Stop one, or wait for one to finish.`    | `Eves is already running 1 task, the most at once. Stop it, wait for it to finish, or change Tasks at once in the settings.`      | task    |                |
| B-182 | Reply, the most tasks at once are running                            | `Eves is already running {n} tasks, the most at once (Settings, Browse mode). Stop one, or wait for one to finish.` | `Eves is already running {n} tasks, the most at once. Stop one, wait for one to finish, or change Tasks at once in the settings.` | task    |                |
| B-183 | Reply, no tab for the task                                           | `No tab to work in.`                                                                                                | `Eves couldn't find a tab to work in. Try again.`                                                                                 | W8, W10 |                |
| B-184 | Reply, the chat's tab was closed                                     | `The tab this conversation belongs to was closed.`                                                                  | `The tab this chat belongs to was closed.`                                                                                        | chat    |                |
| B-185 | Reply, the shortcut's start page is on a blocked site, with a reason | `Cannot start on {site}: {reason}.`                                                                                 | `Eves can't start on {site}. {reason}`                                                                                            | W6, W8  |                |
| B-186 | Reply, the shortcut's start page is on a blocked site, no reason     | `Cannot start on {site}: the site is blocked.`                                                                      | `Eves can't start on {site}. The site is blocked.`                                                                                | W6, W8  |                |
| B-187 | Reply, the task ended with no result                                 | `The run ended unexpectedly.`                                                                                       | `The task ended unexpectedly.`                                                                                                    | task    |                |
| B-188 | Reply, the extension restarted during a task                         | `The run was interrupted when the extension restarted. Ask again to continue.`                                      | `The task was interrupted when the extension restarted. Ask again to continue.`                                                   | task    |                |
| B-189 | Reply, the panel found no saved reply after a restart                | `This reply was lost when the browser or extension restarted.`                                                      | keep                                                                                                                              |         |                |

### Errors: a page can't be read (browser/page-text.ts)

| ID    | Where                                                                               | Text now                                                   | Proposed                                                   | Rule        | Model reads it |
| ----- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- | ----------- | -------------- |
| B-190 | Above the message box, Ask about this page on a page that isn't a website           | `This page cannot be read. Only http and https pages can.` | `Eves can't read this page. Open a website and try again.` | W7, W8, W10 |                |
| B-191 | Above the message box, Ask about this page, the page refused the script             | `Could not read this page: {message}`                      | `Eves couldn't read this page. Try again. ({message})`     | W7, W8, W10 |                |
| B-192 | Above the message box, Ask about this page, the page refused the script, no message | `Could not read this page.`                                | `Eves couldn't read this page. Try again.`                 | W7, W8, W10 |                |
| B-193 | Above the message box, Ask about this page, no text on the page                     | `The page returned no text.`                               | `Eves found no text on this page.`                         | W7          |                |

### Errors: recording a shortcut (workflows/demo-recorder.ts)

| ID    | Where                                                                     | Text now                                                         | Proposed                                                                    | Rule     | Model reads it |
| ----- | ------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------- | -------- | -------------- |
| B-194 | Above the message box, Record a shortcut on a page that can't be recorded | `Open the website where the workflow starts, then press Record.` | `Open the website where the shortcut starts, then press Record a shortcut.` | shortcut |                |

### The steps of a recorded shortcut (workflows/demo.ts)

The steps are written into the third field of the recorded shortcut view, where a person can edit them. The same text goes to the model when the shortcut runs. It is the person's own request in the first person, so it follows the voice of a message, not the voice of Eves. Changing it changes how Eves behaves and needs an eval run (`docs/evals.md`), so every row here is `keep`.

| ID    | Where                                                | Text now                                                                                                                              | Proposed | Rule | Model reads it |
| ----- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---- | -------------- |
| B-195 | Recorded shortcut view, steps, first line            | `Repeat this workflow, which I showed you step by step:`                                                                              | keep     |      | yes            |
| B-196 | Recorded shortcut view, a step, go to a page         | `Go to {address} ("{title}").`                                                                                                        | keep     |      | yes            |
| B-197 | Recorded shortcut view, a step, click                | `Click the {role} "{name}".`                                                                                                          | keep     |      | yes            |
| B-198 | Recorded shortcut view, a step, type                 | `Type "{value}" into the {role} "{name}".`                                                                                            | keep     |      | yes            |
| B-199 | Recorded shortcut view, a step, type a password      | `Enter my password in the {role} "{name}" (ask me for it; do not guess).`                                                             | keep     |      | yes            |
| B-200 | Recorded shortcut view, a step, choose from a menu   | `Choose "{value}" in the {role} "{name}".`                                                                                            | keep     |      | yes            |
| B-201 | Recorded shortcut view, a step, tick or untick a box | `{Check or Uncheck} the {role} "{name}".`                                                                                             | keep     |      | yes            |
| B-202 | Recorded shortcut view, a step, press a key          | `Press {key} in the {role} "{name}".`                                                                                                 | keep     |      | yes            |
| B-203 | Recorded shortcut view, steps, last line             | `Check that each step worked before the next. If a page looks different from what these steps expect, stop and tell me what you see.` | keep     |      | yes            |

### The bridge (src/bridge/connection.ts, bridge/host.ts)

The settings page shows these under the bridge switch. The extension builds the first five. The bridge program sends the last two as `busy` messages. `docs/bridge.md` describes the first, second and last under "Troubleshooting" (lines 85 to 87), so it changes with them.

| ID    | Where                                                               | Text now                                                                                                     | Proposed                                                                                               | Rule | Model reads it |
| ----- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ---- | -------------- |
| B-204 | Settings, bridge status, not installed                              | `The bridge is not installed. Run "eves-bridge install --extension-id {id}", then restart the browser.`      | `The bridge isn't installed. Run "eves-bridge install --extension-id {id}", then restart the browser.` | W8   |                |
| B-205 | Settings, bridge status, installed for another extension            | `The bridge is installed for a different extension id. Run "eves-bridge install --extension-id {id}" again.` | keep                                                                                                   |      |                |
| B-206 | Settings, bridge status, stopped with Chrome's message              | `The bridge stopped: {message}`                                                                              | `The bridge stopped. ({message})`                                                                      | W10  |                |
| B-207 | Settings, bridge status, stopped with no message                    | `The bridge stopped.`                                                                                        | keep                                                                                                   |      |                |
| B-208 | Settings, bridge status, busy with no message                       | `The bridge is busy.`                                                                                        | keep                                                                                                   |      |                |
| B-209 | Settings, bridge status, no token (bridge program)                  | `The bridge has no token. Run "eves-bridge install" again.`                                                  | keep                                                                                                   |      |                |
| B-210 | Settings, bridge status, another profile serves it (bridge program) | `Another browser profile is already serving the bridge.`                                                     | keep                                                                                                   |      |                |

### Tool errors the step list shows

A tool error is written for the model and also appears in the step details, so a person who opens a failed step reads it. These are listed here with `keep`, as the card asks, and marked `yes`. The ones that are about the state of the browser or of a permission are listed. The ones that reject a bad argument from the model (`"ref" must be a non-empty string.`, `"{url}" is not a valid URL.`, `Type at most 5000 characters at once.`, `The arguments were not valid JSON: {text}`, and the same kind in `tools/*.ts`, `browser/keys.ts` and `agent/loop.ts`) are not: the model reads them and fixes its next call, and a person almost never sees one.

The ones about a permission are written to the model (`Do not try to work around this; tell the user.`). See "Changes that need code" for how to give the person a line of their own.

| ID    | Where                                                       | Text now                                                                                                                                           | Proposed | Rule | Model reads it |
| ----- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---- | -------------- |
| B-211 | Step details, the site is blocked                           | `Not allowed on {site}: {reason}. Do not try to work around this; tell the user.`                                                                  | keep     |      | yes            |
| B-212 | Step details, the site is blocked, no reason given          | `the user blocked this site` (the `{reason}` in the row above)                                                                                     | keep     |      | yes            |
| B-213 | Step details, a blocked address, reason                     | `Not a valid web address.` (the `{reason}` in the row above)                                                                                       | keep     |      | yes            |
| B-214 | Step details, a blocked address, reason                     | `Only websites can be used.` (the `{reason}` in the row above)                                                                                     | keep     |      | yes            |
| B-215 | Step details, a site on the default blocklist, reason       | `{site} is on the default blocklist (banking, payments and account security). You can allow it in the settings.` (the `{reason}` in the row above) | keep     |      | yes            |
| B-216 | Step details, the task needs a plan first                   | `Before acting, call propose_plan with your plan and wait for the user to approve it.`                                                             | keep     |      | yes            |
| B-217 | Step details, you denied an action                          | `The user declined this action. Do not retry it; ask the user how to proceed.`                                                                     | keep     |      | yes            |
| B-218 | Step details, you denied the plan                           | `The user rejected the plan. Ask them what to change before trying again.`                                                                         | keep     |      | yes            |
| B-219 | Step details, you stopped the task while an approval waited | `Stopped by the user.`                                                                                                                             | keep     |      | yes            |
| B-220 | Step details, the tab is used by another task               | `Eves is already working in this tab on another task. Stop that task first, or start this one in another tab.`                                     | keep     |      | yes            |
| B-221 | Step details, you cancelled from the debugging bar          | `The user stopped the agent from controlling this tab (Cancel on the debugging bar). Ask them before continuing.`                                  | keep     |      | yes            |
| B-222 | Step details, the browser wouldn't hand over the tab        | `Could not take control of the tab: {message}`                                                                                                     | keep     |      | yes            |
| B-223 | Step details, the browser refused a command                 | `The browser refused {command}: {message}`                                                                                                         | keep     |      | yes            |
| B-224 | Step details, the page is a browser page                    | `This page ({address}) is a browser page that extensions cannot read. Navigate to a website first.`                                                | keep     |      | yes            |
| B-225 | Step details, the page can't be read                        | `Could not read the page: {message}`                                                                                                               | keep     |      | yes            |
| B-226 | Step details, the page didn't answer                        | `The page did not respond.`                                                                                                                        | keep     |      | yes            |
| B-227 | Step details, a screenshot failed                           | `Could not take a screenshot: {message}`                                                                                                           | keep     |      | yes            |
| B-228 | Step details, a screenshot can't be drawn                   | `Could not draw the screenshot.`                                                                                                                   | keep     |      | yes            |
| B-229 | Step details, a zoom is outside the screenshot              | `The region is outside the screenshot, which is {width}x{height}.`                                                                                 | keep     |      | yes            |
| B-230 | Step details, a recording can't be drawn                    | `Could not draw the recording.`                                                                                                                    | keep     |      | yes            |
| B-231 | Step details, a recording can't be saved                    | `Could not save the recording: {message}`                                                                                                          | keep     |      | yes            |
| B-232 | Step details, no recorder                                   | `Recording is not available.`                                                                                                                      | keep     |      | yes            |
| B-233 | Step details, the tab was closed                            | `The tab no longer exists.`                                                                                                                        | keep     |      | yes            |
| B-234 | Step details, a new tab can't be opened                     | `Could not open a tab.`                                                                                                                            | keep     |      | yes            |
| B-235 | Step details, a tab that isn't one of the task's            | `Tab {id} is not one of the agent's tabs. Use tabs_context to list them.`                                                                          | keep     |      | yes            |
| B-236 | Step details, no element with that ref                      | `No element {ref} on the page now. The page may have changed; call read_page or find again.`                                                       | keep     |      | yes            |
| B-237 | Step details, an element that isn't visible                 | `Element {ref} is not visible.`                                                                                                                    | keep     |      | yes            |
| B-238 | Step details, an element that isn't a form field            | `Element {ref} is not a form field; use click or type instead.`                                                                                    | keep     |      | yes            |
| B-239 | Step details, a menu has no such option                     | `No option "{value}". Options: {list}`                                                                                                             | keep     |      | yes            |
| B-240 | Step details, an upload with no saved file of that name     | `The user has no saved file named "{name}".`                                                                                                       | keep     |      | yes            |
| B-241 | Step details, an upload with no attached file of that name  | `No attached file is named "{name}". Attached: {list}.`                                                                                            | keep     |      | yes            |
| B-242 | Step details, an upload with no attached files              | `The user has not attached any files to this task.`                                                                                                | keep     |      | yes            |
| B-243 | Step details, an upload download failed                     | `Could not download {address}: {message}`                                                                                                          | keep     |      | yes            |
| B-244 | Step details, an upload download was refused                | `Downloading {address} failed: {status}.`                                                                                                          | keep     |      | yes            |
| B-245 | Step details, an upload that is too large                   | `The file is larger than 10 MB.`                                                                                                                   | keep     |      | yes            |
| B-246 | Step details, a saved file read with no pinned file         | `The user has not pinned any files.`                                                                                                               | keep     |      | yes            |
| B-247 | Step details, a saved file read with another name           | `No pinned file is named "{name}". Pinned: {list}.`                                                                                                | keep     |      | yes            |
| B-248 | Step details, a saved file that has gone                    | `{name} is no longer in the saved files.`                                                                                                          | keep     |      | yes            |
| B-249 | Step details, a skill that doesn't exist                    | `There is no skill named "{name}". Skills: {list}.`                                                                                                | keep     |      | yes            |
| B-250 | Step details, no skills at all                              | `There are no skills.`                                                                                                                             | keep     |      | yes            |
| B-251 | Step details, a skill file that doesn't exist               | `The skill "{name}" has no file "{path}". Files: {list}.`                                                                                          | keep     |      | yes            |
| B-252 | Step details, a tool that doesn't exist                     | `There is no tool named {name}.`                                                                                                                   | keep     |      | yes            |

## Changes that need code, not only text

These proposals can't be made by editing one string. They are listed so an engineer knows what else to change, and so a card can be cut from each.

1. **Split the label of an element, one for the person and one for the model.** `describe()` and `label` in `src/tools/targets.ts` build `[e12] button "Send"` once. The model needs the ref for its next call, so the tool result keeps it. The approval prompt, the step summary and the notification need `"Send"`. Add a second field to `Target` (say `shown`), built from the rows in "targets.ts", and use it in `click`, `hover`, `drag`, `type`, `form_input`, `upload_file`, in `key`'s `where`, and in the summaries. This is the piece that `Model reads it` marks `yes` on every action line: the label.
2. **Plain words for roles.** Add one map for `{role}` when the element has no name, applied wherever the person reads it: `textbox` to `text field`, `searchbox` to `search field`, `combobox` to `drop-down`, `listbox` to `list`, `spinbutton` to `number field`, `slider` to `slider`, and the role itself otherwise. `src/workflows/demo.ts` already turns `textbox` into `field` for its prompt, and that stays as it is.
3. **Step titles stop adding the ref.** In `stepTitle` in `Message.tsx`, drop the `[{ref}]` detail. The tool's summary now holds the element's name, so the title and the summary read as `Click "Send message"`. For `navigate` with `back` or `forward`, the title becomes `Go back` or `Go forward`.
4. **Say how a step went to a screen reader.** Add a visually hidden span after the title and summary in `Step`: `, working`, `, done` or `, failed`. `.sr-only` exists in `options.css` only, so the panel's stylesheet needs it. A failed step also shows the first sentence of its error as the summary when it has none.
5. **Hidden kind words on chips.** The page chip gets a hidden `Page: ` before its title. The attachment chips, above the message box and on a sent message, get a hidden `Image`, `PDF` or `Text` before the name. `Saved files` rows already show the kind.
6. **The order of the attachment details.** `details` in `AttachmentChips` is built as size, then cost, then the warning. For a file that was cut, it becomes `Cut to fit`, size and tokens. For an image that won't be sent, `Won't be sent` first and the size after. The layout change that cuts the line with an ellipsis is `t_59a3d6d5`; this order is what makes the cut safe.
7. **Plurals.** Real plurals, with a numeral and no `(s)`, in these summaries: `batch`, `read_console_messages`, `read_network_requests`, `find`, `get_page_text`, `propose_plan`, `read_page`, `tabs_context`, `scroll`, and in the recording count. A small helper that takes a count, a singular and a plural covers all of them.
8. **Checkboxes.** `form_input` sets a box with `true` or `false`. The prompt and the summary say `Check "{name}"` and `Uncheck "{name}"`, so the code picks the verb from the value.
9. **The tab's title for Switch tab.** `switch_tab` has the tab id only. It can read the title with `ctx.tabs.list()` before it switches and give that as the summary.
10. **The scroll summary.** Today it carries the direction and the amount. It becomes the amount alone, with `screen` or `screens`.
11. **Screenshot, zoom and the all seven days schedule.** `screenshot` and `zoom` return no summary. `describeSchedule` returns `Every day at {time}` when all seven days are chosen.
12. **The `"a password field"` quote in `risk.ts`.** The fallback name is wrapped in quotes with the name, so it reads `"a password field"`. Wrap only a real name.
13. **Saved files view, a line under the upload button.** A new `<p>` in `src/ui/SavedFiles.tsx` with the text in the row marked `(new)`. It is always shown, with files or without, and both the side panel and the settings page get it because they share the view. It explains `@` and Pin, so the settings page's own intro doesn't need to. The tooltip `Pin file` depends on it.
14. **Errors that are not a typed error.** Four places show `String(err)` today, when the error isn't the expected class: the side panel's save shortcut form, the recorded shortcut view, the attachment readers and the Saved files view. They take the `Eves couldn't {do the thing}. ({message})` form in the rows.
15. **Tool errors written for the model.** The person who opens a failed step reads `The user declined this action. Do not retry it; ask the user how to proceed.`, which is for the model. The rows keep the text because the model needs it. Split it the way `wording.md` says (out of scope): the code builds one text for the person and one for the model. Suggested person text for the five that happen most: `You denied this action.`, `You denied this plan.`, `You stopped this task.`, `Eves isn't allowed on {site}. {reason}` and `Eves needs a plan approved first.`.
16. **A sentence that names a setting.** `Eves is already running…` names `Tasks at once`. The settings deck (`S-`) owns that label. If it renames the field, this sentence follows.
17. **The bridge messages and `docs/bridge.md`.** Two bridge rows change (`The bridge isn't installed.` and `The bridge stopped. ({message})`). `docs/bridge.md` quotes the first in its Troubleshooting table (line 85), so the docs change in the same commit. The bridge program in `bridge/host.ts` sends the last two rows, and they stay as they are.

### Tests that name the old text

Changing text breaks tests that look it up. A search of `tests/` for the old strings found these. The list is a start, not a promise that it is complete: each card should search again for the rows it applies, and fix the match in the same commit as the text.

| Spec                                                        | Looks up                                        | Row that changes it                                    |
| ----------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------ |
| `tests/e2e/actions.spec.ts:96`, `tests/e2e/chat.spec.ts:50` | `Thought for`, `Thoughts`                       | the thinking toggle                                    |
| `tests/e2e/agent.spec.ts:197`                               | button `Reject`                                 | plan approval                                          |
| `tests/e2e/files.spec.ts:17`, `:18`                         | button and region `Files`                       | folder button, Saved files view                        |
| `tests/e2e/files.spec.ts:107`                               | `Save notes.txt to my files`                    | attached file, save button                             |
| `tests/e2e/files.spec.ts:131`                               | `Used file: lease.txt`                          | what the reply used                                    |
| `tests/e2e/history.spec.ts:125`                             | searchbox `Search conversations`                | History search                                         |
| `tests/e2e/attachments.spec.ts:47`, `:118`                  | `won't be sent`, `cut to fit`                   | attachment details (the words stay, the order changes) |
| `tests/e2e/record.spec.ts:16`, `:39`                        | `Record a workflow`, region `Recorded workflow` | record button, recorded shortcut view                  |
| `tests/live/workflows.spec.ts:78`, `:94`, `:104`            | the same two, and `Run it now`                  | the same, and the run button                           |

`tests/e2e/ask-page.spec.ts` and `tests/e2e/tab-sessions.spec.ts` look up `Ask about this page`, which the deck keeps.
