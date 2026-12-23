# Icons

The one icon set for the side panel, where each icon goes, and how the header and the toolbar icon behave at small sizes. Open [icons-preview.html](icons-preview.html) in a browser to see it all in both themes.

The theme does not change. No colour, accessible name, `title` or visible label changes either. The only layout change is the header at 380 px and below.

## 1. The set

Every icon is one `<path>` on a 24 unit grid:

- `viewBox="0 0 24 24"`, `width` and `height` from the `size` prop.
- **Line icons:** `fill="none"`, `stroke="currentColor"`, `stroke-width="2"`, `stroke-linecap="round"`, `stroke-linejoin="round"`.
- **Solid icons** (`StopIcon` and `RecordIcon` only): `fill="currentColor"`, no stroke.
- `aria-hidden="true"` and `focusable="false"`. The button or the text beside the icon carries the name.

The stroke width is 2 grid units for the whole set and never changes per place. That draws 1.5 px at 18 px and about 1.2 px at 14 px, close to the weight of the text next to it.

| Name               | Means                         | Shape                                            |
| ------------------ | ----------------------------- | ------------------------------------------------ |
| `PlusIcon`         | New chat                      | Plus                                             |
| `FolderIcon`       | Saved files                   | Folder with a tab                                |
| `ClockIcon`        | History                       | Clock face, hands at four o'clock                |
| `GearIcon`         | Settings                      | Gear, six teeth                                  |
| `ArrowLeftIcon`    | Back to chat                  | Arrow with a shaft                               |
| `ArrowUpIcon`      | Send                          | Arrow with a shaft                               |
| `StopIcon`         | Stop                          | Solid rounded square                             |
| `PaperclipIcon`    | Attach files                  | Paperclip on the diagonal                        |
| `CloseIcon`        | Remove, delete, a failed step | Cross                                            |
| `CheckIcon`        | A finished step               | Check mark                                       |
| `SpinnerIcon`      | A running step                | Three quarters of a ring, open at the top right  |
| `ChevronRightIcon` | Thinking, closed              | Chevron                                          |
| `ChevronDownIcon`  | Thinking, open                | Chevron                                          |
| `PageIcon`         | A page, or a text or PDF file | Upright sheet, one corner cut, two lines of text |
| `ImageIcon`        | An image file                 | Wide frame with a hill and a sun                 |
| `RecordIcon`       | Record a workflow             | Solid dot, like the one in the recording banner  |

A page is upright and an image is wide, so the two differ in outline before you can make out the detail.

Line icons, the `d` of each path:

```ts
const LINES = {
  PlusIcon: 'M12 5v14M5 12h14',
  FolderIcon: 'M3 7a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  ClockIcon: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0zM12 7v5l3 2',
  GearIcon:
    'M9.49 5.46L9.81 2.5A9.75 9.75 0 0 1 14.19 2.5L14.51 5.46A7 7 0 0 1 16.41 6.56L19.13 5.35A9.75 9.75 0 0 1 21.32 9.15L18.91 10.9A7 7 0 0 1 18.91 13.1L21.32 14.85A9.75 9.75 0 0 1 19.13 18.65L16.41 17.44A7 7 0 0 1 14.51 18.54L14.19 21.5A9.75 9.75 0 0 1 9.81 21.5L9.49 18.54A7 7 0 0 1 7.59 17.44L4.87 18.65A9.75 9.75 0 0 1 2.68 14.85L5.09 13.1A7 7 0 0 1 5.09 10.9L2.68 9.15A9.75 9.75 0 0 1 4.87 5.35L7.59 6.56A7 7 0 0 1 9.49 5.46ZM15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0z',
  ArrowLeftIcon: 'M19 12H5M11 6l-6 6 6 6',
  ArrowUpIcon: 'M12 19V5M6 11l6-6 6 6',
  PaperclipIcon:
    'M20.02 12.95L13.31 19.67A5.5 5.5 0 0 1 5.53 11.89L12.95 4.47A3.65 3.65 0 0 1 18.12 9.63L11.4 16.35A1.8 1.8 0 0 1 8.85 13.8L14.86 7.79',
  CloseIcon: 'M6 6l12 12M18 6L6 18',
  CheckIcon: 'M5 13l4 4L19 7',
  SpinnerIcon: 'M21 12a9 9 0 1 1-9-9',
  ChevronRightIcon: 'M9 6l6 6-6 6',
  ChevronDownIcon: 'M6 9l6 6 6-6',
  PageIcon: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM9 12h6M9 16h6',
  ImageIcon:
    'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 9.5h.01M4 18l8.5-7.5L20 17',
};
```

Solid icons:

```ts
const SOLIDS = {
  StopIcon: 'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
  RecordIcon: 'M19 12a7 7 0 1 1-14 0a7 7 0 0 1 14 0z',
};
```

No position needs an icon beyond these 16.

## 2. Sizes

Two sizes cover the panel:

- **18 px** in every 32 px button.
- **14 px** beside text, and in the 24 px remove button.

The `size` prop defaults to 16 and no place uses 16, so always pass it. The buttons keep their size: 32 px, or 24 px for removing an attachment.

| Place                                         | Icon                                              | Size | Colour (as today)                |
| --------------------------------------------- | ------------------------------------------------- | ---- | -------------------------------- |
| Header, New chat                              | `PlusIcon`                                        | 18   | `--text`                         |
| Header, Files                                 | `FolderIcon`                                      | 18   | `--text`                         |
| Header, History                               | `ClockIcon`                                       | 18   | `--text`                         |
| Header, Settings                              | `GearIcon`                                        | 18   | `--text`                         |
| View title bar, Back to chat                  | `ArrowLeftIcon`                                   | 18   | `--text`                         |
| Composer, Attach files                        | `PaperclipIcon`                                   | 18   | `--text-muted`                   |
| Composer, Send (32 px circle)                 | `ArrowUpIcon`                                     | 18   | `--accent-text`                  |
| Composer, Stop (32 px circle)                 | `StopIcon`                                        | 18   | `--text`                         |
| Composer chip, Record a workflow              | `RecordIcon`                                      | 14   | `--text-muted`                   |
| Composer chip, Ask about this page            | `PageIcon`                                        | 14   | `--text-muted`, `--text` when on |
| Sent message, page chip                       | `PageIcon`                                        | 14   | `--text-muted`                   |
| Sent message, file chips                      | `PageIcon`, or `ImageIcon` when `kind` is `image` | 14   | `--text-muted`                   |
| Attachment row above the composer             | `PageIcon`, or `ImageIcon` when `kind` is `image` | 14   | `--text`                         |
| Attachment row, Remove (24 px button)         | `CloseIcon`                                       | 14   | `--text`                         |
| Saved file row, in the panel and the settings | `PageIcon`, or `ImageIcon` when `kind` is `image` | 14   | `--text-muted`                   |
| History row, Delete (32 px button)            | `CloseIcon`                                       | 18   | `--text`                         |
| Thinking toggle, after the label              | `ChevronRightIcon` closed, `ChevronDownIcon` open | 14   | `--text-muted`                   |
| Step, before the title                        | `SpinnerIcon`, `CheckIcon`, `CloseIcon`           | 14   | See [States](#3-states)          |

Saved file rows and steps stay at 14 px for a reason: the text under them is indented 22 px, which is 14 px of icon and the 8 px gap.

### Markup

- An icon is already hidden from assistive technology. Where an `aria-hidden` span held only the character, replace the whole span with the icon.
- Keep the `.step-icon` and `.saved-file-icon` spans. They set the colour.
- In chips, keep the space between the icon and the text. It is the gap.

### Alignment

A character sits on the text baseline by itself and an SVG does not. These rules centre each icon. They were tried on the built panel, where every icon in a button or a row landed on the centre line.

Header, chip and view title bar rules:

```css
button.icon {
  display: grid;
  place-items: center;
}

.chip svg {
  vertical-align: -3px;
}
```

Composer, message and file rules:

```css
.composer .send,
.attachment-remove {
  display: grid;
  place-items: center;
}

.page-chip svg {
  vertical-align: -3px;
}

.attachment > svg {
  flex: none;
}

.saved-file-icon {
  display: flex;
}

.thinking-toggle {
  align-items: center;
}

.step-icon {
  display: flex;
  align-self: center;
}
```

`button.icon` also covers Delete in the history rows. Add these declarations to the rules that exist. Chips stay inline so that a long page title still ends in an ellipsis.

## 3. States

### Steps

| Step status | Icon          | Colour         | Motion                                    |
| ----------- | ------------- | -------------- | ----------------------------------------- |
| `running`   | `SpinnerIcon` | `--text-muted` | One turn a second while the reply streams |
| `done`      | `CheckIcon`   | `--ok`         | None                                      |
| `error`     | `CloseIcon`   | `--danger`     | None                                      |

The shapes differ without the colour: an open ring, a check, a cross.

The step mark no longer uses `pulse`. It turns, and only while its message is still streaming:

```css
.message[aria-busy='true'] .step.running .step-icon {
  animation: step-spin 1s linear infinite;
}

@keyframes step-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .message[aria-busy='true'] .step.running .step-icon {
    animation: none;
  }
}
```

- **Reduced motion:** the ring stays still, at full strength, open at the top right. It does not fade or pulse instead.
- **Stopped tasks:** when a person stops a task in the middle of a step, a step that is cut off keeps the status `running` in the data, and a screen reader hears it as `stopped` (#95). A step that still finishes is `done`. A step that fails with a text for the person is `failed` and shows that text: if Eves was waiting for an approval, it says `You stopped this task.` (#91). The `aria-busy` condition is there so that its ring stands still under "Stopped." and does not turn forever.

### Thinking toggle

`ChevronRightIcon` when closed, `ChevronDownIcon` when open. Swap the icon, with no turning animation. The label keeps its own `pulse` while the model thinks.

### Header buttons

The icon has the same shape and size in every state. Only the button around it changes, as it does today:

| State                           | Button                                             | Icon     |
| ------------------------------- | -------------------------------------------------- | -------- |
| Rest                            | Transparent                                        | `--text` |
| Hover                           | `--bg-subtle` background                           | `--text` |
| Pressed (`aria-pressed="true"`) | `--accent-soft` background, 1 px `--accent` border | `--text` |
| Focus from the keyboard         | 2 px `--accent` outline, 1 px away                 | `--text` |
| Disabled (New chat, empty chat) | The whole button at 50% opacity                    | `--text` |

Only Files and History have a pressed state, because they open a view over the chat. Don't fill the icon when it is pressed.

### Send and Stop

Send and Stop swap in the same 32 px circle, so the centre must not move. Send at rest is `--accent-text` on `--accent`, and 50% opacity when there is nothing to send. Stop is `--text` on `--bg-raised` with the normal border.

## 4. The narrow header

**Choice: a second row. Breakpoint: 380 px.**

- **Above 380 px:** one row, as today. The model picker gives up width first and cuts its name with an ellipsis. The switch and the four buttons keep their size.
- **380 px and below:** two rows. The model picker has the first row to itself. The second row has the Chat and Browse switch on the left and the four buttons on the right.

```
381 px and wider
┌────────────────────────────────────────────────┐
│ qwen3:2… v           [Chat|Browse]  +  F  H  S │
└────────────────────────────────────────────────┘

380 px and narrower
┌──────────────────────────────────────┐
│ qwen3:27b v                          │
│ [Chat|Browse]             +  F  H  S │
└──────────────────────────────────────┘

+ New chat   F Files   H History   S Settings
```

Why a second row:

- The switch and the buttons need about 255 px. In one row at 320 px that leaves about 37 px for the model picker, which is not enough to read a name.
- A shorter switch would need letters or two new icons. Browse lets the model act on pages, so its name should stay readable.
- 380 px is where one row stops leaving the picker about 100 px, enough for the start of a name such as `qwen3:27b`.
- The order on screen stays the order in the markup, so Tab still moves left to right and top to bottom.

The second row makes the header about 32 px taller.

No markup changes. Add this to the header rules:

```css
.model-picker {
  flex: 0 1 auto;
  min-width: 0;
  text-overflow: ellipsis;
}

.header-actions {
  flex: none;
}

@media (max-width: 380px) {
  .panel-header {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  .model-picker {
    max-width: 100%;
  }

  .model-picker + .header-actions {
    flex: 1 0 100%;
  }

  .model-picker + .header-actions .mode-switch {
    margin-right: auto;
  }
}
```

The media query goes after the rules it overrides, `.mode-switch` included. Before a server is connected the header shows "Eves" and no switch. That fits in one row at 320 px, and the `+` selectors leave it alone.

### What must be true at 320 px

Check each of these in Chat and in Browse, in light and in dark, with the model name `hf.co/unsloth/Qwen3-30B-A3B-Instruct-GGUF:Q4_K_M`:

1. `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.
2. The model picker, both switch options, New chat, Files, History and Settings each lie fully inside the viewport: left edge at 0 or more, right edge at 320 or less.
3. New chat, Files, History and Settings are each 32 by 32 px, on one row.
4. The bottom of the model picker is above the top of the switch.
5. The switch shows the full words "Chat" and "Browse".
6. The model picker's computed `text-overflow` is `ellipsis`.

At 381 px, checks 1, 2 and 3 hold too, and the picker, the switch and the buttons are on one row.

An ellipsis only shows when the rule is there as the page loads. Styles pasted into the developer tools afterwards cut the name with no ellipsis, so check it in a build.

## 5. The toolbar icon

At 16 and 32 px the icon is the "E" of the wordmark on the green tile. At 48, 96 and 128 px, and in `public/logo.png`, it stays the full tile. The 128 px icon keeps its 16 px of transparent padding.

**Source:** a crop of `assets/eves-logo.png`. No second source file.

The crop is a square window. All numbers are fractions of the logo's width, measured from its top left corner:

| Window | Fraction | Pixels in the 1254 px logo |
| ------ | -------- | -------------------------- |
| Left   | 0.07     | 88                         |
| Top    | 0.258    | 324                        |
| Side   | 0.48     | 602                        |

A square window that holds the whole "E" also catches the "v", which tucks in under the top arm of the "E". So inside the window, keep only what is left of this edge and paint the rest with the script's `FOREST` colour:

| Height in the logo | Keep pixels left of |
| ------------------ | ------------------- |
| Less than 0.4147   | 0.4944              |
| 0.4147 to 0.5183   | 0.4123              |
| 0.5183 and more    | 0.4362              |

The edge runs through the green gap between the two letters and touches neither.

The window has no corners of its own. Take its transparency from the whole tile, scaled to the window, so that the small icons get the same rounded corners as the large ones.

This function does all of it. It takes the logo after `cutCorners` and returns a square that the existing `resize` accepts:

```js
const MARK = { left: 0.07, top: 0.258, side: 0.48 };

/** The right edge of the "E" at a height in the logo, clear of the "v". */
function markEdge(y) {
  if (y < 0.4147) return 0.4944;
  return y < 0.5183 ? 0.4123 : 0.4362;
}

/** The "E" alone on the tile, for the sizes where the wordmark is unreadable. */
function markTile(logo) {
  const size = Math.round(MARK.side * logo.width);
  const left = Math.round(MARK.left * logo.width);
  const top = Math.round(MARK.top * logo.width);
  const rgba = new Float64Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const from = ((top + y) * logo.width + left + x) * 4;
      const keep = (left + x) / logo.width < markEdge((top + y) / logo.width);
      for (let ch = 0; ch < 3; ch++) rgba[o + ch] = keep ? logo.rgba[from + ch] : FOREST[ch] / 255;
      // The rounded corners of the whole tile, scaled to the window.
      const cx = Math.floor(((x + 0.5) / size) * logo.width);
      const cy = Math.floor(((y + 0.5) / size) * logo.width);
      rgba[o + 3] = logo.rgba[(cy * logo.width + cx) * 4 + 3];
    }
  }
  return { width: size, height: size, rgba };
}
```

How the "E" sits on the tile, the same at both sizes:

- Centred by its outline in both directions.
- About 81% of the tile high and 67% wide. That is 13 of 16 px, and 26 of 32 px.
- Clear of the rounded corners. No part of the "v" shows.
- No outline, shadow or padding.

The pixels of 48, 96 and 128 px and of `public/logo.png` must not change. The bytes can: Node versions compress a PNG differently, and Node 26 rewrites the current files with identical pixels.

## 6. For the wording pass

Naming problems seen while going through the panel. Nothing here changes with the icons.

1. **Files has several names.** The header button is "Files" to screen readers and "Saved files" in its tooltip. The view it opens is titled "Files", the list inside is "Saved files", and the Save button on an attachment says "my files".
2. **Steps don't say how they went.** Running, done and failed are told apart only by an icon that is hidden from screen readers. A failed step gives its reason only after it is opened.
3. **Send and Stop have no tooltip.** Every other icon button has one.
4. **The page chip on a sent message doesn't say what it is.** It shows a page title, and only the hidden icon says that the page went with the message.
5. **Attachments don't say their kind.** Text or image is told only by the hidden icon. Saved files write "Text", "PDF" or "Image".
6. **A recording changes name on the way.** "Record a workflow" leads to "Recorded workflow", which is saved as a "shortcut".
7. **Chat and conversation.** The button says "New chat", History searches "conversations", and the way back is "Back to chat".

## 7. Sources and licences

No icon comes from another set, so there is no notice to add to the module. All 16 were drawn for Eves on the 24 unit grid.

- `FolderIcon` and `PaperclipIcon` redraw the two SVGs that were already in this repository (MIT), to the grid and the stroke above.
- The other shapes are plain geometry: lines, arcs and circles. The gear is six teeth between two circles.
- The "E" is cropped from the Eves logo in `assets/`.
