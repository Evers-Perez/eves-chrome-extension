# Architecture

This page grows with each phase. For now it records the shape the code is
meant to take.

## Processes

| Piece                                        | Runs in        | Job                                                                                                   |
| -------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------- |
| Background (`src/entrypoints/background.ts`) | Service worker | Owns the agent loop, talks to the LLM server, attaches the debugger, saves run state after every step |
| Side panel (`src/entrypoints/sidepanel/`)    | Extension page | Chat UI; sends requests to the background and renders streamed events                                 |
| Options (`src/entrypoints/options/`)         | Extension page | Server and model settings, site permissions                                                           |
| Content scripts (`src/entrypoints/content/`) | Web pages      | Page reading helpers and the on-page indicator                                                        |

The agent loop lives in the service worker, not the panel, so a run continues
when the panel is closed, and scheduled tasks can start without it.

## Talking to the server

`src/providers/` holds the LLM clients. The OpenAI-compatible client
(`/v1/chat/completions`, streaming) is the default; Ollama-specific extras such
as capability detection use the native API when it is available.

## Chat (Phase 1)

```
side panel ──port "eves-chat"──▶ background ──fetch, SSE──▶ LLM server
   ▲   chat.start / chat.stop        │
   └──── chat.reasoning / chat.content / chat.done / chat.error
```

- **A panel per tab** (`src/browser/side-panel.ts`): there is no panel for
  the whole window. Clicking the toolbar icon (or its shortcut) calls
  `sidePanel.setOptions` for that tab with `sidepanel.html?tab=<id>` and
  opens it, inside the click's user gesture. Chrome shows the panel only on
  tabs that have one, and keeps each tab's panel page alive while another tab
  is in front.
- **Sessions** (`src/storage/tab-sessions.ts`): each tab's panel keeps its
  conversation (`src/agent/conversation.ts`) and conversation id in
  `chrome.storage.session` under `tabSession:<tab id>`, so it survives
  closing the panel but not the browser. Closing the tab drops it (the
  conversation stays in the history); a tab Chrome replaces passes it on.
  Tabs a run opens join the run's session (`tabOwners`), so opening the panel
  on one shows the conversation that started the run. Every save carries its
  writer's id, and a panel takes in saves by others on its session. The panel
  page opened in a tab of its own (as from a notification) uses a `default`
  session.
- The background accepts the port only from the extension's own pages, loads
  the settings, and streams the reply (`src/agent/chat.ts`) to every open
  panel; each shows only its own turns. Closing the panel doesn't stop the
  reply: it goes on in the background and, when it ends, is written into the
  panel's session and the history. A reopened panel asks for replies still
  running with `agent.sync`, as for agent runs.
- **Keeping the worker alive** (`src/browser/keep-alive.ts`): Chrome stops a
  service worker after 30 seconds without extension events, which a slow
  model call with no panel open can reach. While a reply or run is in
  progress, a cheap API call every 20 seconds keeps it running.
- "Ask about this page" runs a small function in the panel's tab with
  `chrome.scripting` to collect its readable text, cut to the configured
  budget, and sends it inside `<page>` tags with the question.
- `src/browser/server-origin.ts` keeps one dynamic `declarativeNetRequest`
  rule that removes the `Origin` header from the extension's requests to the
  configured server (see [server setup](servers/README.md)).

## Browse mode (Phase 2)

```
panel ──agent.start──▶ background: agent-runner ──▶ agent/loop ──▶ LLM server
  ▲                        │                          │
  └── agent.step, chat.* ──┘ (to every open panel)    └──▶ tools/* ──▶ tabs
```

- **Runner** (`src/browser/agent-runner.ts`): starts in the panel's tab (the
  tab the user is on, for the panel page opened in a tab), puts it in the
  chat's tab group, asks Ollama what the model supports (images, tools), and
  starts the loop. A chat has one group, remembered in `session:chatGroups`
  (`src/storage/chat-groups.ts`). It starts out with the chat's short title, or
  named after the request when the chat has none (see "Chat titles" below). A
  follow-up joins the group and keeps its name and colour. If the group is
  gone, or is in another window than the tab, the run makes a new one with the
  same name. The run belongs to the background, not the panel: closing the
  panel does not stop it. The reply's state is saved to
  `chrome.storage.session` after every step, and a reopened panel asks for it
  with `agent.sync`.
- **Chat titles** (`src/browser/chat-naming.ts`): a chat's short title names
  its tab group and its row in the history. The background asks the same model
  for it (`src/agent/chat-title.ts`), in Browse mode when the model's first
  reply is in, in Chat mode after the chat's first finished reply. Nothing
  waits for that call. It sends only the chat's first message, gets 15 seconds
  and is made once per chat, whichever mode comes first. If it brings no title,
  the group and the row keep the names they have. A chat that a shortcut's
  unattended run started gets no title.
- **Loop** (`src/agent/loop.ts`): one model call per step, with a token cap
  and low reasoning effort. Tool calls are run in order and their results
  sent back; screenshots go in a separate user message, since tool messages
  are text-only. The loop ends when the model answers without a tool call, or
  at the step limit.
- **Tools** (`src/tools/`): `read_page`, `find`, `get_page_text`,
  `screenshot`, `zoom`, `navigate`, `tabs_context`, `tabs_create`,
  `switch_tab`. Each file holds the JSON schema the model sees and the
  executor. Tools act only on the agent's tabs.
- **Page outline** (`src/browser/page-map.ts`): a function injected with
  `chrome.scripting` lists headings and interactive elements, each with a ref
  like `[e12]`. Refs are kept in the extension's isolated world (not in the
  DOM), so pages cannot read or forge them, and they stay stable while the
  page is loaded.
- **Screenshots** (`src/browser/capture.ts`): scaled to 1024 px wide as
  JPEG. A tab on screen is captured with `tabs.captureVisibleTab`, which needs
  no debugger. A tab the user isn't looking at is captured through the
  debugger (`Page.captureScreenshot`), so the user keeps their tab; if that
  fails within 3 seconds, the tab is shown for a moment and the user's tab
  given back.
- **Working out of sight** (`src/browser/agent-tabs.ts`): a run brings its
  tabs to the front only while the user is on one of them. Once they move
  to another tab, tabs the run opens stay in the background and `switch_tab`
  doesn't take focus. While the run lasts its tabs aren't auto-discardable
  (Memory Saver), and the debugger turns on focus emulation, so pages behave
  as if focused while hidden.
- **Several tasks at once:** each tab's panel can run its own task. A tab
  belongs to at most one run, agent task or bridge (`src/browser/tab-claims.ts`):
  starting a task in a tab another one is working in is refused, and so is a
  bridge call there. A new group is named after the request (filler like
  "can you please" dropped, cut to 28 characters) until the model gives the
  chat a title. Its colour is the first that no running task has and no other
  chat's group that is still open. A scheduled shortcut's group is always
  `Eves /<name>`. The page's Stop button stops the run that
  drew the indicator on that page, and only it. When a run ends it detaches the
  debugger and hides the indicator on its own tabs; a Cancel on Chrome's
  debugging bar holds until a new task starts that can reach the tab: the task
  forgets it for its starting tab and the other tabs in its group, except a tab
  another run holds.
  `session:runningTasks` lists running tasks, and the panel shows the ones from
  other tabs with their state and a Show button (which brings the tab forward
  with its panel). **Tasks at once** in the settings (default 3) limits how
  many run together; one more is refused with a message. Their model calls go to
  the server in parallel, and the server decides how to serve them.
- **Run state** (`src/browser/attention.ts`): the run's group title reads
  "Eves" while working, "Eves · needs you" while it waits for an approval,
  and "· done", "· failed" or "· stopped" at the end. The toolbar badge shows
  "!" while any run waits. When a run asks for approval or ends and the user
  isn't watching it (on one of its tabs with the panel open there), a
  notification says so; clicking it brings the run's tab forward and tries to
  open the panel there. Runs the user started wait for an answer with no time
  limit.
- **Context budget** (`src/agent/budget.ts`): before each call, all but the
  newest screenshot are replaced with a note, then the oldest tool results
  are shortened until the estimate fits the budget.
- **Models without tool calling** (`src/agent/text-tools.ts`): tools are
  described in the system prompt and the model replies with
  `<tool_call>{...}</tool_call>`. The same parser catches tool calls a model
  writes as text while native calling is on, and the loop switches to text
  mode if the server rejects the `tools` field.

## Acting, with permission (Phase 3)

```
tool ──authorize()──▶ PermissionGate ──policy──▶ allow │ ask │ block
                          │ ask, or risky
                          ▼
              agent.approval ──▶ panel card ──agent.approve──▶ answer
```

- **Policies** (`src/permissions/policy.ts`): each site is `allow`, `ask` or
  `block`. A site's entry covers its subdomains, and the most specific entry
  wins. Sites without an entry use the default (`ask`), except those on the
  built-in blocklist (banking, payments, password managers, account security,
  government identity), which are blocked until the user allows them.
- **Ask / Auto** (the side panel's switch in browse mode): sets that default,
  `permissions.defaultPolicy`, to `ask` or `allow`; it is the same setting as
  "Other sites" on the settings page. Auto never overrides blocked sites, the
  blocklist, sites explicitly set to `ask`, risky-action confirmation or a
  required plan. A run watches the settings, so a switch mid-task applies
  from the next action, and the on-page indicator says when it is acting
  without asking.
- **Gate** (`src/permissions/gate.ts`): tools call `authorize()` with the
  tab's address before they read a page or act on it. A blocked site refuses
  both, though the tab's title and address can still reach the model.
  Reading, scrolling, hovering and navigating need no approval elsewhere;
  clicking, typing, pressing keys, dragging and setting form fields ask on
  `ask` sites. The user can allow once, for the rest of the task, or always
  (saved to the site list). A refusal is a tool error the model reads and is
  told not to work around. A `ToolError` can carry a second text for the
  person (`shown`), which the failed step shows in the panel.
- **Risky actions** (`src/permissions/risk.ts`): a heuristic on the element's
  label, the field and the URL flags buying, paying, deleting, sending,
  subscribing, agreeing to terms, entering passwords or card details, and
  acting on checkout pages. When it flags a step and the setting is on, Eves
  asks even on allowed sites, and offers only "Allow once". It can miss some.
- **Plans** (`src/tools/propose-plan.ts`): with "ask for a plan" on, the
  model must call `propose_plan` (steps and sites) and the user approves it
  before any action; approved sites then skip per-action prompts, though
  Eves still asks about a step the heuristic flags, if that setting is on.
- **Input** (`src/browser/debugger.ts`, `keys.ts`): clicks, typing, keys,
  scrolling and drags go through `chrome.debugger` (`Input.dispatch*`), so
  pages receive trusted events. The debugger is attached on the first
  action and detached when no run is active. If the user presses Cancel on
  Chrome's debugging bar, the agent stops acting on that tab for the task.
  `form_input` sets select, checkbox and text values directly from the
  isolated world and fires `input` and `change`.
- **Targets** (`src/tools/targets.ts`): tools take an element ref (scrolled
  into view and clicked at its centre) or a screenshot coordinate (scaled
  back to CSS pixels). The element under the point is described in the
  approval prompt and checked by the risk rules.
- **Indicator** (`src/browser/indicator.ts`): before each step, a glowing
  frame and a "Eves is working in this tab" badge with a Stop button are
  drawn in a shadow root on the agent's tab. Stop aborts the run; the
  background accepts the message only from tabs it drew on.

## Remaining tools (Phase 4)

- **Console and network** (`src/browser/devtools-log.ts`, `src/tools/devtools.ts`):
  the first `read_console_messages` or `read_network_requests` call enables
  the `Runtime`, `Log` and `Network` protocol domains on the tab. Up to 500
  messages and 500 requests are kept per tab in memory, and dropped when the
  debugger detaches. `Runtime.enable` replays console messages logged before
  collection started; requests made before that are missing, and the tool
  says so.
- **JavaScript** (`src/tools/javascript.ts`): offered only when "Let Eves run
  JavaScript" is on (off by default). Code runs in the page's own context
  with `Runtime.evaluate`, with a 10 second limit; results come back as JSON,
  cut at 10,000 characters. It counts as an action, so on sites set to ask,
  Eves asks before it runs a script, unless the person already approved the
  site for the task or approved a plan that covers it.
- **Window size** (`src/tools/resize-window.ts`): `windows.update` on the
  agent tab's window.
- **Uploads** (`src/tools/upload.ts`): the file is one the user attached to
  the task, text the model wrote, a download (up to 10 MB, fetched without
  cookies, and refused from blocked sites), or a screenshot. It is built in the page's isolated world and set on
  a file input with `DataTransfer`, or dropped on a drop zone. Uploads always
  count as risky, so Eves asks about each one while that setting is on.
- **Recordings** (`src/browser/recorder.ts`, `src/lib/gif.ts`): while the
  model records, a frame of the tab is taken after each step and captioned
  with it, kept as a JPEG. On stop (or when the run ends) the frames are
  encoded as a looping GIF, 640 px wide, at most 60 frames, with one palette
  of the 256 most common colours, and saved to `Downloads/Eves/`. Captures
  are spaced at least 550 ms apart, as Chrome limits how often a tab can be
  captured.
- **Batch** (`src/tools/batch.ts`): runs up to 20 tool calls in order in one
  step, each through the same permission checks, and stops at the first error.

## Attachments

- **Reading** (`src/files/read.ts`): in the side panel. Text files are decoded
  as UTF-8 (and refused if they look binary), images are downscaled on a
  canvas to at most 1568 px on the longer side, and PDF text is pulled out
  with pdf.js, which is loaded only when a PDF is attached. Its WebAssembly
  decoders stay off, since the extension's CSP does not allow them and only
  text is needed.
- **Budget** (`src/files/attachments.ts`): the files in one message may take
  half of the context budget. Earlier files keep their text and later ones are
  cut, with a note to the model saying how much it sees. Each attachment keeps
  its full text until it is sent, so removing a file lets the others grow back.
- **To the model** (`toModelMessages`): text and PDFs go in `<file>` tags
  before the message; images go as image parts only when the model accepts
  images (from Ollama's `/api/show`, or the Screenshots setting), and as a
  one-line note otherwise. A message without images stays a plain string.
- **Saving**: attachments are saved with the conversation without their raw
  bytes, with only the text that was sent, and only by name above 512 KB.
  The raw bytes (up to 10 MB) stay in memory and go with a browse task, so
  `upload_file` can put the file on a page. The agent's screenshot budget
  never drops images in the conversation it was given, only its own.

## Saved files

- **Storage** (`src/storage/files.ts`): an index of metadata (name, type,
  size, date, pinned, description) plus one `chrome.storage.local` item per
  file with what the model reads (text, or a downscaled image) and the
  original bytes, for uploads and downloads. Up to 10 MB per file and 200 MB
  in all. Clearing the history leaves them alone.
- **Saved files** (`src/ui/SavedFiles.tsx`): the same component in the side
  panel (a `PanelView`, like History) and on the settings page. Files are
  read with the same code as attachments; an attached file can also be saved
  from its chip.
- **`@` in the composer**: matches saved file names like `/` matches
  shortcuts. Choosing one adds it as an attachment (with `savedId`), so it is
  fitted to the budget and sent like any attached file.
- **Pinned files** (`src/agent/saved-files.ts`): like skills, the model sees
  only names and descriptions, and `read_saved_file` returns a file's text
  (cut to the file budget) or, for models that can see, its image. Chat
  offers the tool only when something is pinned; each file read shows as
  "Used saved file" above the reply. `upload_file` can also take
  `saved_file`, so a browse task can upload any saved file, with approval.

## Skills

- **Format** (`src/skills/format.ts`): a `SKILL.md` with a front matter
  header (`name`, `description`, and `disable-model-invocation` for "only
  when you type /name"), then Markdown instructions, plus text reference files
  beside it. Other header keys are ignored, so skills written for other
  agents import as they are. Imports keep only text files; scripts and
  binaries are listed as left out. `src/skills/zip.ts` reads stored and
  deflated zips (deflate through `DecompressionStream`) and writes stored
  ones.
- **Storage** (`src/storage/skills.ts`): one `chrome.storage.local` item,
  sorted by name. Skills and shortcuts share names, so `/name` is never
  ambiguous. Three example skills are added once, as "only when you type /name",
  so they show the format without changing any conversation.
- **Chosen with `/`**: the composer offers shortcuts and skills in one menu.
  Choosing a skill puts `/name ` in the box; on send, the skill's
  instructions are copied into the user turn (`turn.skill`), so a saved
  conversation keeps what was sent even if the skill changes later.
- **Picked by the model** (`src/agent/skills.ts`): enabled skills that aren't
  typed-only are listed by name and description in the system prompt, and
  `load_skill` returns a skill's instructions or one of its reference files.
  In browse mode it is one more tool. Plain chat gets it too, but only when
  there is something to load: `runChat` then allows up to three rounds of
  `load_skill` before a final round without tools, and reports each skill
  it loaded with a `chat.used` event, shown above the reply. Models without
  tool calling get the tool described in the prompt, as in browse mode.
- **Saved from chat** (`save_skill` in `src/agent/skills.ts`): when the
  user's own typed text in the conversation mentions "skill" (not pages,
  files or a skill they chose), the panel sends `saveSkill` with
  `chat.start` and chat offers `save_skill`. It adds a new skill through
  `saveSkill`, with the same checks as the settings page, and never
  replaces one. It is saved as "only when you type /name", so text the model
  read can't make it run by itself. The panel watches the skills item, so
  the new skill is in the `/` menu at once; the reply shows "Saved skill:
  /name". Browse mode doesn't offer it.

## Workflows (Phase 5)

- **History** (`src/storage/history.ts`): each conversation is one
  `chrome.storage.local` item, plus an index of first messages, newest first;
  the newest 100 are kept. The panel saves on every new turn and status change.
  A chat's short title is an item of its own, `chatTitle:<id>`, which only the
  background sets: the panel and the background both rewrite the index, and
  either could erase a title kept there. It is removed with its conversation.
  The view shows the title, or the first message when there is none, and
  searches both.
  Agent runs carry their conversation's id and write their final reply into
  it, so a run that ends after the panel closed is still saved.
- **Shortcuts** (`src/storage/shortcuts.ts`): a name, prompt, mode, optional
  start page and optional schedule. Typing `/` in the composer lists them; a
  user message can be saved as one. A browse shortcut with a start page opens
  it in a new tab and works there.
- **Schedules** (`src/workflows/schedule.ts`, `scheduler.ts`): daily, on
  chosen weekdays, or every 1 to 24 hours, in local time. Each scheduled
  shortcut has one `chrome.alarms` alarm at its next run; alarms are kept in
  step with the shortcuts, survive restarts, and fire on startup if missed.
  A scheduled (or "Run now") run is unattended: it opens its own tab in the
  background, in a collapsed group named after the shortcut, and never brings
  tabs to the front. Screenshots go through the debugger, as for any hidden
  tab. Its tab gets a session holding its conversation, so opening the panel
  there shows the run.
- **Notifications** (`src/workflows/notify.ts`): unattended runs ask for
  approval with a notification (Allow once / Deny, or Approve plan / Deny)
  as well as in any panel showing the conversation. Unanswered requests are
  denied after 10 minutes. A notification also reports the result; clicking
  it opens the conversation in a tab (`sidepanel.html?conversation=<id>`).
  Runs started from the panel notify the same way when the user isn't
  watching, but wait for an answer, and clicking shows the run's tab.
- **Recorded workflows** (`src/workflows/demo-capture.ts`,
  `demo-recorder.ts`, `demo.ts`): a script in the recorded tab (re-injected
  after each page load) reports trusted clicks, typing, selections,
  checkboxes and Enter presses, described by role and label; URL changes
  are recorded too. The value of a password field is left out while the page
  hides it. Steps are kept in session storage, through a queue so quick bursts
  are not lost. On stop they become an editable prompt and start page, saved
  as a browse shortcut.

## Release (Phase 6)

- **Onboarding** (`src/entrypoints/welcome/`): opens on first install. It
  probes the usual local addresses for Ollama, LM Studio, llama.cpp, vLLM and
  Jan (`src/providers/detect.ts`, one at a time, 1.5 s each), pointing the
  Origin rule at each candidate and back at the saved server afterwards. It
  then lists the chosen server's models and says what the selected one can
  do (tools, images) from Ollama's `/api/show` when available.
- **Compatibility table:** `tests/live/tasks.spec.ts` saves one result file
  per model in the gitignored `live-results/`, under a public label
  (`EVES_MODEL_LABEL`), and `npm run compat` rewrites the generated part of
  `docs/compatibility.md`.
- **Store material:** `docs/store/listing.md` holds the listing text and
  permission reasons; `npm run store:screenshots` makes the screenshots from
  scripted runs against the mock server.

## Bridge (Phase 7)

- **Processes:** an MCP client starts `eves-bridge mcp` (stdio). Chrome
  starts `eves-bridge host` through native messaging when Eves connects
  (`chrome.runtime.connectNative('com.eves.bridge')`, only while the bridge
  setting is on). The two meet on a Unix socket (a named pipe on Windows) in
  the bridge folder, `~/.eves` by default. Both are one bundled file,
  `eves-bridge.mjs` (`bridge/`, bundled with esbuild).
- **Trust:** the folder is mode 700 and the socket 600; each connection sends
  the token from the folder first (compared in constant time). The host
  manifest allows only the Eves extension ids given at install. A second
  browser profile's host finds the socket alive and reports "busy" instead of
  taking it over.
- **Protocol** (`src/bridge/protocol.ts`): `list` and `call` requests and
  `tools`, `result` and `error` answers, plus host events (`ready`, `busy`,
  `clients`). The host prefixes request ids with the client's number to route
  answers back.
- **In Eves** (`src/bridge/`): `connection.ts` keeps the port open while the
  setting is on, reconnects with backoff, and records a status the settings
  page shows (with what to do when the host is missing or registered for
  another id). `session.ts` runs calls with the same tools, permission gate
  and on-page indicator as the agent, in a tab group named "Eves bridge";
  approvals go through `askUser` with a notification and the 10-minute limit.
  It never shares a tab with a task from the panel: a call in a tab a task
  is working in is refused.
  After a minute without calls it detaches the debugger from its own tabs.
  The Stop button on a page the bridge drew on stops bridge calls.
- **MCP server** (`bridge/mcp.ts`): registers the tools Eves lists (JSON
  schemas through the SDK's `fromJsonSchema`), re-checks every 5 seconds
  while Eves is away and every minute while present, and updates its list
  (with a list-changed notification) when Eves's list changes.
