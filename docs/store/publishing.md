# Publishing to the Chrome Web Store

Each release that release-please cuts is uploaded to the Chrome Web Store and
submitted for review by `.github/workflows/chrome-web-store.yml`, using
`wxt submit` with the store's API v2 and a Google Cloud service account.

## One-time set-up

1. **First upload, by hand.** The API only updates an item that exists. In the
   [developer dashboard](https://chrome.google.com/webstore/devconsole),
   register as a developer, add a new item with the release zip, and fill in
   the store listing ([listing.md](listing.md)), privacy practices and
   permission justifications. Note the **item id** and, under Account, the
   **publisher id**.
2. **Service account.** In a Google Cloud project, enable the _Chrome Web
   Store API_, create a service account (no roles needed) and create a JSON key
   for it.
3. **Grant it access.** In the developer dashboard, under Account, add the
   service account's email so it can publish for you.
4. **GitHub.** Create an environment named `chrome-web-store` (optionally with
   yourself as required reviewer, so each submission waits for approval) and
   set, on the repository or that environment:

   | Name                                  | Kind     | Value                       |
   | ------------------------------------- | -------- | --------------------------- |
   | `CHROME_EXTENSION_ID`                 | variable | item id                     |
   | `CHROME_PUBLISHER_ID`                 | variable | publisher id                |
   | `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` | variable | `client_email` from the key |
   | `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY`  | secret   | `private_key` from the key  |
   | `CHROME_PUBLISH_TYPE`                 | variable | optional, see below         |

   `CHROME_EXTENSION_ID` must be a repository variable: the job checks it
   before it enters the environment. Then delete the JSON key file.

5. **Check.** Run the _Chrome Web Store_ workflow by hand; its default dry run
   checks the credentials without uploading anything.

The job is skipped while `CHROME_EXTENSION_ID` is unset, so releases keep
working before the store item exists.

## Each release

Merging the release pull request tags the release, attaches the zip to it and
submits the same version to the store. By default the publish type is
`STAGED_PUBLISH`: after review approves it, the version waits for you to press
**Publish** in the dashboard. Set `CHROME_PUBLISH_TYPE` to `DEFAULT_PUBLISH` to
go live as soon as it is approved.

The store refuses a version number it has already received, so a rerun cannot
publish twice; a fix needs a new release.

## Locally

`npx wxt submit init` walks through the same values and writes them to
`.env.submit` (git-ignored). `npx wxt submit --dry-run` then checks them.
