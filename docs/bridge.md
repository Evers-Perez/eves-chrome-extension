# The bridge: Eves for other apps (MCP)

The bridge lets AI apps on your computer that speak the
[Model Context Protocol](https://modelcontextprotocol.io) (desktop assistants,
code editors, agent frameworks) use Eves's browser tools: read pages, find
elements, click, type, navigate, take screenshots and so on, in your Chrome.

```
MCP client ⇄ eves-bridge mcp ⇄ socket ⇄ eves-bridge host ⇄ native messaging ⇄ Eves
```

- **Your rules apply.** Reading a page and acting on it follow Eves's site
  permissions, and Eves goes by the site in the tab's address bar. Blocked
  sites stay blocked. A connected app can also see the titles and addresses of
  the tabs it works in. On sites set to "ask", Eves asks before it clicks or
  types. By default, it also asks on every site when it notices a step that
  enters a password, uploads a file, or clicks a button or link that says buy,
  delete or send. It can miss some. Since you may not be looking at the side
  panel, Eves asks with a notification (Allow once / Deny); no answer in 10
  minutes means no. The side panel's Ask / Auto switch applies here too: in
  Auto, sites you haven't set don't ask.
- **Off by default.** Nothing listens until you turn it on in Eves's settings.
- **Only you.** The bridge's socket and token live in a folder (`~/.eves`), and
  every connection must present the token. On macOS and Linux, only your user
  account can read that folder. On Windows, it has the permissions of the folder
  it's in, which is your user folder unless you chose another.
- **Its own tabs.** Calls work in a tab group named "Eves bridge", starting
  from the tab you have open. The page shows "Eves is working in this tab"
  with a Stop button while the bridge is in use, until a minute after the last
  call.

## Set up

1. Install [Node.js](https://nodejs.org) 22 or later.
2. Download `eves-bridge.mjs` from the
   [latest release](https://github.com/Evers-Perez/eves-chrome-extension/releases/latest),
   or build it from a clone with `npm run bridge:build` (it lands in
   `.output/`). Keep it somewhere stable: the browser runs it from there.
3. In Eves's settings, under **Bridge for other apps**, copy the install
   command (it contains your Eves extension id) and run it where you saved the
   file:

   ```sh
   node eves-bridge.mjs install --extension-id <your Eves id>
   ```

   For Eves from the Chrome Web Store, `node eves-bridge.mjs install` is
   enough: the id defaults to the store's. An unpacked build has its own id,
   so give it.

   It registers the bridge with Chrome, Chromium, Brave and Edge (on macOS and
   Linux, only those that are installed; choose with `--browser`). For a browser started with
   `--user-data-dir`, add `--user-data-dir <that folder>`.

4. Restart the browser and turn on **Let other apps use the browser through
   Eves**. The settings page shows **Connected**.
5. Add Eves to your MCP client. `node eves-bridge.mjs config` prints the entry,
   for example:

   ```json
   {
     "mcpServers": {
       "eves": {
         "command": "/usr/local/bin/node",
         "args": ["/Users/you/Tools/eves-bridge.mjs", "mcp"]
       }
     }
   }
   ```

`node eves-bridge.mjs status` checks the set-up, and `uninstall` removes the
registration.

## Tools

The MCP server lists the tools Eves offers, as Eves lists them: `read_page`,
`find`, `get_page_text`, `screenshot`, `zoom`, `navigate`, `tabs_context`,
`tabs_create`, `switch_tab`, `click`, `type`, `form_input`, `key`, `scroll`,
`hover`, `drag`, `upload_file`, `read_console_messages`,
`read_network_requests`, `resize_window` and `batch`, plus `javascript` when
"Let Eves run JavaScript" is on. Screenshots come back as images.

While the browser is closed or the bridge is off, the list is empty; the
server notices when Eves comes back and tells the client the list changed.

## Troubleshooting

| Eves's settings say                      | What to do                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| The bridge isn't installed               | Run the install command, then restart the browser                           |
| Installed for a different extension id   | Run the install command again (unpacked builds can change id when moved)    |
| Another browser profile is serving it    | Only one profile at a time; turn the bridge off in the other one            |
| Connected, but the client lists no tools | Restart the MCP client, or check it runs the `mcp` command of the same file |

A tool call that says the user declined was denied by you or timed out; the
client should not retry it.
