# Wording guide

Status: applied on 2026-12-23.

This guide sets how Eves talks and what it calls things. The copy decks cite its rule numbers (W1, W2) and its glossary names. Most strings in Eves are already plain, so a deck marks them `keep` and leaves them alone.

## Voice

Eves talks to one person who runs their own model, and it says "you". It sounds like a friend who knows the settings, with short sentences and the plain word. It says what happens and stops. The README sets the voice, because Evers wrote it that way in #46, with lines like "Replies stream in, and you can watch the model think." and "That's why Eves exists." Where a team writing rule and the README disagree, the README wins.

## Rules

The rules start from the team's writing rules. W1 to W5 are the product rules and W6 to W10 are the team rules, applied to Eves. Every "before" below is the text as it ships on `develop` at 2b142d4, with example values filled in where the code builds the string, such as `e10` for a ref and `example.com` for a site.

### W1 Names, not ids

No internal id, ref, coordinate or raw count format in text a person reads. Name the thing the way it looks on the page. Ids stay in the step detail, which a person opens on purpose.

| Before                              | After                  |
| ----------------------------------- | ---------------------- |
| `Click [e10] button "Send message"` | `Click "Send message"` |

Source: the approval prompt. `src/tools/click.ts` builds it from `label` in `src/tools/targets.ts`, as `[ref] role "name"`.

### W2 One name

Use the glossary name for a thing in labels, tooltips, accessible names and docs alike.

| Before                                                            | After                                                |
| ----------------------------------------------------------------- | ---------------------------------------------------- |
| `aria-label="Files"` and `title="Saved files"` on the same button | `aria-label="Saved files"` and `title="Saved files"` |

Source: the header button in `src/entrypoints/sidepanel/App.tsx`.

### W3 Short labels

A label is three words or fewer. Move the rest into helper text. Two kinds of label are not cut to three words. A button that grants a permission says what it covers, even past three words. A checkbox label is one sentence that says what turning it on does, so W4 covers it and W3 doesn't.

| Before                               | After  |
| ------------------------------------ | ------ |
| `Allow acting without asking (Auto)` | `Auto` |

Source: the "Other sites" menu in `src/entrypoints/options/SitePermissions.tsx`. The approval buttons `Allow for this task` and `Always allow on this site` stay, because a shorter label would not say how far the permission reaches.

### W4 Short helper text

Helper text is one sentence. A second sentence stays only when it answers a worry the first one leaves open, such as safety, and the copy deck says which worry.

| Before                                                                                                                                                                                                                                                                                                                        | After                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Instructions for tasks you do often, like how to fill in a form or the tone you write in. Type /name in the side panel to use one. Unless a skill is set to “only when I type it”, the model also sees its name and description and loads it when it fits. Skills are instructions only: Eves never runs scripts from them.` | `Instructions you save and use by typing /name in the side panel. Eves never runs scripts from them.` |

Source: the Skills intro in `src/entrypoints/options/App.tsx`. The first sentence keeps `/name`, because that is how a person uses a skill and no other text on the page says so. The second sentence stays because people worry about what a downloaded skill can run.

### W5 Tooltips name actions

A tooltip says what the button does, in the label's own words. It doesn't explain the feature.

| Before                                      | After          |
| ------------------------------------------- | -------------- |
| `Attach files (or drop or paste them here)` | `Attach files` |

Source: the paperclip button in `src/entrypoints/sidepanel/Composer.tsx`.

### W6 One idea

One idea per sentence. A colon or a semicolon never joins two sentences, so use a full stop. A colon is fine before a value, like `Used skill: expense-form`.

| Before                                                  | After                                                |
| ------------------------------------------------------- | ---------------------------------------------------- |
| `Started; you will get a notification when it is done.` | `Started. You'll get a notification when it's done.` |

Source: the status after Run now, in `src/entrypoints/options/Shortcuts.tsx`.

### W7 Active voice

Name who acts, and use the plain verb.

| Before                                                                                     | After                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Eves may act on example.com without asking each time. Risky actions are still confirmed.` | `Eves may act on example.com without asking each time. It still asks when it notices a step that enters a password, uploads a file or clicks a button that says buy, delete or send.` |

Source: the plan approval in `src/entrypoints/sidepanel/Message.tsx`. The second sentence stays because it tells the person what the plan doesn't skip.

### W8 Match the README

Say "you" and "your", never "I" or "my". Use contractions in sentences. Labels and buttons aren't sentences, so they have none. The README shows how, for example "Switch back and it's where you left it, even halfway through a task."

| Before                                                          | After                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `On sites you have not allowed, Eves asks before every action.` | `By default, Eves asks before it clicks or types on sites you haven't allowed. By default, it also asks on every site when it notices a step that enters a password, uploads a file, or clicks a button or link that says buy, delete or send. It can miss some. You can change both in settings.` |

Source: the welcome page, step 3, in `src/entrypoints/welcome/App.tsx`. The same first-person slip shows in `Save to my files` and `Only when I type it`.

### W9 No stock phrases

No greeting, no praise, no filler and no phrase that would fit any app. Phrases like "Ask anything", "Thoughts", "Welcome to Eves" and "Something went wrong" go. Say what the control does or what to type.

| Before         | After      |
| -------------- | ---------- |
| `Ask anything` | `Ask Eves` |

Source: the message box placeholder in Chat mode. The text people see comes from `src/entrypoints/sidepanel/App.tsx:472`. The one in `src/entrypoints/sidepanel/Composer.tsx:224` is a fallback. Browse mode already says `What should Eves do?`.

### W10 Say what happened

An error says what happened, then what to do, then the code and the server's own detail in parentheses at the end. People who run their own server debug from that detail, so it stays. With no detail, the parentheses hold only the code. When nothing can help, the error says what happened and stops.

| Before                                  | After                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| `The server rejected the API key (401)` | `The server didn't accept the API key. Check the key in settings. (401: <server detail>)` |

Source: `src/providers/openai.ts`, which appends the server's own detail after the status. The existing `Your saved files are at the 200 MB limit. Delete some to make room.` in `src/storage/files.ts` already follows the rule.

### README exceptions

Four README sentences join clauses with a semicolon, at lines 70 to 72, 100 to 102, 121 to 123 and 169 to 171. Lines 130 to 131 join two sentences with a colon. W6 leaves them alone, and so do the other rules with the README's long feature bullets. The README is checked against the glossary only.

## Glossary

Use the name in the Name column in every string a person reads. Code identifiers such as `deny` and `shortcut` stay as they are. The Where now column points at the strings the copy decks must change, as they stand on `develop` at 2b142d4.

| Thing                                     | Name                                        | Replaces                                                    | Where now                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Why                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Files you keep in the browser             | Saved files (verb: save)                    | Files, my files, kept files, Upload files                   | Header button `aria-label="Files"` and view title `Files` (`sidepanel/App.tsx`). `Save to my files` (`Attachments.tsx`). `Files kept in this browser to use again.` (`options/App.tsx`). Menu kind `File` (`Composer.tsx`). `Used file` (`Message.tsx`). `Upload files` (`SavedFiles.tsx`). README line 115, `Keep files you reuse in the browser`. Listing, `keep files in the browser`.                                                                                                                                                                                            | Files alone can mean the ones on one message, and Saved files is already the settings heading and the `@` menu title.                                                                                                                                                                                 |
| Files on one message                      | Attached files                              | nothing                                                     | `Attached files` lists and `Attach files` button. They stay.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | They are a different thing, so they keep a different name.                                                                                                                                                                                                                                            |
| One thread of messages                    | chat                                        | conversation                                                | `No saved conversations yet.`, `Search conversations`, `No conversations match “…”.` (`History.tsx`). `the conversation comes to about` and `start a new chat to keep it all` (`sidepanel/App.tsx`). `The tab this conversation belongs to was closed.` (`agent-runner.ts`). `in every conversation` (`options/App.tsx`). README lines 70, 110, 117 and 151.                                                                                                                                                                                                                         | `New chat` and "Your chats" already say chat, and it's the shorter word.                                                                                                                                                                                                                              |
| What Eves does when you ask in Browse     | task                                        | run (as a noun)                                             | `The run was interrupted when the extension restarted. Ask again to continue.` and `The run ended unexpectedly.` (`agent-runner.ts`). README line 85, `doesn't stop the run`.                                                                                                                                                                                                                                                                                                                                                                                                        | The panel already says `Other tasks`, and settings says `Tasks at once`. "Run" stays as a verb, as in `Run now`.                                                                                                                                                                                      |
| A saved prompt you run again with `/name` | shortcut (recording one: Record a shortcut) | workflow, saved task                                        | `Record a workflow` (`sidepanel/App.tsx`). `Recorded workflow` as label and heading (`DemoDraft.tsx`). `Open the website where the workflow starts, then press Record.` (`demo-recorder.ts`). README line 20, `saved tasks`. Listing, `**Workflows:**`.                                                                                                                                                                                                                                                                                                                              | `Save as shortcut`, the `/name` menu and the Shortcuts settings already use it.                                                                                                                                                                                                                       |
| Who acts in the browser                   | Eves acts. The model reads and receives.    | the agent, the model as the one acting                      | `What the model may do on each site` (`options/App.tsx`). `Let the model run JavaScript in pages` (`options/App.tsx`). `Ask the model for a plan to approve before it acts` (`SitePermissions.tsx`). `Give <model> a task.` (`sidepanel/App.tsx`). `Let the model read and navigate pages to do a task` (mode tooltip). `Browse gives the model a task` (`welcome/App.tsx`). README line 81 and line 103, `While the agent is working on a page`. README lines 79, 99 and 118, where `the model` uploads a file or proposes a plan. Listing, `the user sends the agent to any site`. | Eves is the name on the panel, the page frame and the notifications, so it's the one a person sees acting. "Browser agent" may still say what Eves is.                                                                                                                                                |
| The "no" on an approval                   | Deny                                        | Reject                                                      | `Reject` on the plan approval (`Message.tsx`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The action prompt, the notification button and the code's own decision already say Deny.                                                                                                                                                                                                              |
| The program that runs the model           | server                                      | model server, LLM server                                    | `1. Connect your model server` (`welcome/App.tsx`). `your model server` (`options/App.tsx:508`). README line 23, `Set up a model server`, line 140, `An OpenAI-compatible LLM server`, and line 148, `a model server`. Listing, `Needs a model server.`                                                                                                                                                                                                                                                                                                                              | The panel, the settings and the welcome buttons already say server. `model server` may stay on first mention in the README and the store listing.                                                                                                                                                     |
| Where the server listens                  | server address                              | Server URL, base URL                                        | `Server URL` (`options/App.tsx`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | People type an address like `http://localhost:11434`, and the welcome page and `CONTRIBUTING.md` already say address.                                                                                                                                                                                 |
| The default for sites you haven't set     | Ask and Auto                                | Ask before acting (Ask), Allow acting without asking (Auto) | Both menu options (`SitePermissions.tsx`). The two tooltips (`sidepanel/App.tsx`). `(Auto)` in the Browse empty state. `The Ask / Auto switch in the side panel changes this too.` README line 100, `Ask / Auto switch`, stays.                                                                                                                                                                                                                                                                                                                                                      | The switch already reads Ask and Auto, and the long forms say it twice.                                                                                                                                                                                                                               |
| The setting for one site                  | Allow, Ask, Block                           | nothing                                                     | The Permission menu in `SitePermissions.tsx`. They stay.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | They name a site you did set, while Ask and Auto name the sites you haven't, and Auto acts as Allow for those.                                                                                                                                                                                        |
| The two modes                             | Chat and Browse                             | chat mode, browse mode (lowercase)                          | `In browse mode the model reads pages` (`options/App.tsx`). `chat and browse mode` and `browse mode falls back` (`welcome/App.tsx`).                                                                                                                                                                                                                                                                                                                                                                                                                                                 | They are the names of the two switch positions, which the panel shows with capitals.                                                                                                                                                                                                                  |
| A task that is waiting for an answer      | needs you                                   | waiting on you, needs your answer                           | README line 87, `waiting on you`. `Eves: a task needs your answer` (`attention.ts`). The tab group title and the task list already say `needs you`.                                                                                                                                                                                                                                                                                                                                                                                                                                  | It's short enough for a tab group title, and the code and the panel already use it.                                                                                                                                                                                                                   |
| What the model does before it answers     | thinking                                    | reasoning, thoughts                                         | `Thoughts` and `Thought for ${seconds} s` (`Message.tsx`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | The README says "watch the model think", and the setting already says `Show the model's thinking`. The one exception is `Reasoning effort` and `Reasoning effort per step` (`options/App.tsx`), which stay, because that is the server parameter's name and people search their server's docs for it. |

Two notes on how to write these names.

- Write Chat and Browse with a capital when they name the mode, as in "Browse mode" or "switch to Chat". Write chat and browse in lowercase when they're plain verbs, as in "chat with your model".
- In a sentence, describe Ask and Auto with plain words, such as "asks before acting" or "acts without asking". Keep the capitalised names for the switch and the menu.

### README name clashes

The README is the voice sample, and it still calls some things by two names. Its text changes only to match the glossary, and its voice stays.

| Thing                     | README says                                | Lines                   | Glossary name |
| ------------------------- | ------------------------------------------ | ----------------------- | ------------- |
| A saved prompt            | `saved tasks` and `shortcut`               | 20 against 110 to 114   | shortcut      |
| Who acts                  | `the model`, `Eves` and `the agent`        | 79, 81, 99, 103, 118    | Eves          |
| One thread of messages    | `chat` and `conversation`                  | 70 to 72, 110, 117, 151 | chat          |
| The server                | `model server`, `LLM server` and `server`  | 23, 140, 148, 175       | server        |
| What Eves does when asked | `task` and `run`                           | 81 against 85           | task          |
| A task waiting for you    | `waiting on you` and `needs your approval` | 87 and 88               | needs you     |
| Files you keep            | `Keep files you reuse` and `a saved file`  | 115 against 118         | Saved files   |

A sentence can still say a task "needs your approval", so that wording stays. The status itself is always "needs you".

## Patterns

Each pattern applies the rules above. A row marked `keep` shows text that's already right.

### Button labels

Start with the verb. Use sentence case, no full stop and three words or fewer (W3). Name the object only when two buttons side by side would read the same. The question above a group of buttons carries the context, so the buttons don't repeat it. The exception is a button that grants a permission. It says what it covers, even past three words (W3).

| Now                                                                      | Proposed            |
| ------------------------------------------------------------------------ | ------------------- |
| `Allow once`, `Allow for this task`, `Always allow on this site`, `Deny` | keep                |
| `Reject`                                                                 | `Deny`              |
| `Record a workflow`                                                      | `Record a shortcut` |
| `Save as shortcut`                                                       | keep                |

### Tooltips

Name the action (W5). Give an icon button a tooltip. A button with a visible label gets one only when it adds the object or a key.

| Now                                                    | Proposed              |
| ------------------------------------------------------ | --------------------- |
| `Save to my files, to use it again later`              | `Save to Saved files` |
| `Pin it, so the model can read it when it is relevant` | `Pin file`            |
| `Back to chat (Esc)`                                   | keep                  |

The tooltip says where the file goes, because `Save file` reads as a download to disk in a browser. The accessible name follows it. It is now `Save ${f.name} to my files` (`Attachments.tsx:115`) and becomes `Save {name} to Saved files`. The meaning of Pin moves into the helper text of the Saved files view.

### Empty states

One sentence that says what belongs here or what to do next, and a second one only for a reason (W4). No greeting.

| Now                                                                                                                                                           | Proposed                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `No saved conversations yet.`                                                                                                                                 | `No saved chats yet.`                                                   |
| `Give <model> a task. It works in this tab and any tabs it opens, in a tab group named after the task, and asks before acting on sites you have not allowed.` | `Give Eves a task. It asks before acting on sites you haven't allowed.` |

The second sentence of the Browse empty state stays because it tells the person whether Eves asks before it acts. When the switch is on Auto, it reads "It acts without asking on sites you haven't set."

### Helper text

One sentence (W4). Say what the field does or what to enter, and don't repeat the label.

| Now                                                                              | Proposed                                                                          |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `Stopping a reply does not stop the server; it keeps generating up to this cap.` | `Stopping a reply doesn't stop the server, so it keeps writing up to this limit.` |
| `Stored in this browser profile only and sent only to the server above.`         | keep                                                                              |

### Error messages

What happened, then what to do, then the code and the server's detail in parentheses (W10). No lead-in such as "Error:" or "Something went wrong:".

| Now                                                                        | Proposed                                                                                          |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `Not found (404)` followed by the server's detail                          | `The server didn't find the model or the address. Check both in settings. (404: <server detail>)` |
| `Your saved files are at the 200 MB limit. Delete some to make room.`      | keep                                                                                              |
| `Cut off at the token limit. Raise it in the settings for longer replies.` | keep                                                                                              |

For an error Eves can't explain, say what Eves couldn't do, then what to do, then the code's own message in parentheses. A bare exception never stands alone in front of a person. For the skills page, which now shows `Something went wrong: ${message}` (`Skills.tsx:35`), that reads `Eves couldn't save the skill. Try again. (<message>)`.

A 404 from `/v1/chat/completions` usually means the server doesn't have the model. Ollama answers that way. That is why the 404 text names the model first.

### Status text

A word or a short phrase with no full stop. A task's state is lowercase where it follows a name or a title, as in `Eves · needs you`. Status text that stands alone starts with a capital, as in `Saving…` and `Thinking…`. Use the same five words everywhere a task shows its state: working, needs you, done, failed and stopped. A step in a conversation uses the same words, except needs you, and a screen reader hears one after the title, as in `Click, stopped`. A job in progress ends with an ellipsis.

| Now                                       | Proposed                 |
| ----------------------------------------- | ------------------------ |
| `Thinking…` while it runs                 | keep                     |
| `Thought for 1 s`, when the time is known | `Thinking · 12 s`        |
| `Thoughts`, when there is no time         | `Thinking`               |
| `Eves: a task needs your answer`          | `Eves: a task needs you` |
| `Eves · needs you`                        | keep                     |
| `Saving…`                                 | keep                     |

The thinking toggle keeps the time, because how long the model thought tells a person whether their `Reasoning effort` setting is worth it. The chevron and `aria-expanded` show open and closed.

### Plurals and counts

Write a numeral and the real plural, with no `(s)` (W1). Drop a count the person can't act on.

| Now                       | Proposed         |
| ------------------------- | ---------------- |
| `5 action(s)`             | `5 actions`      |
| `3 message(s)`            | `3 messages`     |
| `1 matches`               | `1 match`        |
| `1280x800`                | drop the summary |
| `1 file, 12 KB of 200 MB` | keep             |

Zero reads "No matches", as the code already does.

### Placeholders

Show an example value or say what to type. Don't repeat the label, and use no full stop.

| Now                                                  | Proposed                              |
| ---------------------------------------------------- | ------------------------------------- |
| `standup`, `weekly-order`, `example.com`             | keep                                  |
| `Test the connection to list models, or type a name` | `Test the connection, or type a name` |
| `Ask anything`                                       | `Ask Eves`                            |
| `What should Eves do?`                               | keep                                  |

### Step text

A verb, then the thing as the page shows it, in double quotes (W1). The step title holds the verb and the summary holds the thing. With no name, say the role in plain words, like "Click the button". With no element, say "the page". A person never sees a ref or a coordinate.

| Now                                          | Proposed                                                |
| -------------------------------------------- | ------------------------------------------------------- |
| `Click [e10] button "Send message"`          | `Click "Send message"`                                  |
| `Type "{text}" into [{ref}] {role} "{name}"` | `Type "{text}" into "{name}"`                           |
| `{role} "{name}" at ({x}, {y})`              | `"{name}"`, or `the {role}` when the page gives no name |
| `Switch tab` with the summary `tab 3`        | `Switch tab` with the tab's title                       |
| `Go to {url}`                                | keep                                                    |

## Out of scope

This guide covers text a person reads. It leaves out text the model reads, which is the system prompts, the tool descriptions, the tool results and the tool errors. The starter skills' instructions go to the model too, so they stay as they are. Changing any of this changes how Eves behaves and needs an eval run (`docs/evals.md`).

Some strings reach both the person and the model. The label `[e10] button "Send message"` is built once in `src/tools/targets.ts`. It feeds the approval prompt the person reads and the tool result `Clicked [e5] button "Save"` the model reads. A tool error in the step detail is another case. A string like that is split first, so the code builds one text for the person and one for the model. Then only the person's text changes.

## Copy deck format

Every copy deck uses this table, with these columns in this order. The two lines below sit in a `text` block, so the formatter leaves them as written. A deck pastes them as its header.

```text
| ID | Where | Text now | Proposed | Rule | Model reads it |
| --- | --- | --- | --- | --- | --- |
```

- `ID` is a prefix and a number, such as `P-001`. Count from 1 and pad to three digits. The prefixes are `P-` for the side panel, `B-` for text the background produces (steps, approvals, notifications, the on-page indicator and errors), `W-` for the welcome page, `S-` for the settings page, `R-` for the README and `L-` for the store listing.
- `Where` is the screen and the control, in words a tester can find.
- `Proposed` is the new text, or `keep`.
- `Rule` is the `W` number or the glossary term that applies. It stays empty for `keep`.
- `Model reads it` is `yes` when the same string is also sent to the model. It's also `yes` when only a piece of the string is shared. The deck then names that piece in its "Changes that need code, not only text" section, and `Proposed` stays the new text.

Two example rows show the shape.

| ID    | Where                                      | Text now                            | Proposed               | Rule | Model reads it |
| ----- | ------------------------------------------ | ----------------------------------- | ---------------------- | ---- | -------------- |
| B-001 | Approval prompt, the action line           | `Click [e10] button "Send message"` | `Click "Send message"` | W1   | yes            |
| P-001 | Side panel, header, folder button, tooltip | `Saved files`                       | keep                   |      |                |
