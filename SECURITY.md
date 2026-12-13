# Security policy

This extension can read and act on web pages, so security reports matter even
at this early stage.

## Reporting a vulnerability

Please report privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
(the **Report a vulnerability** button on the repository's Security tab).
Do not open a public issue.

Include what an attacker can do, the steps to reproduce, and the extension
version. You should hear back within a week.

## Scope

In scope:

- A web page making the agent act without the user's approval (prompt
  injection that bypasses the permission checks).
- Bypassing a site's block or ask policy.
- Leaking the configured server key or chat history to a page or another
  origin.
- Anything that lets a page script reach extension APIs.
- A page adding steps to a workflow the user is recording, or starting,
  answering or changing scheduled runs.
- Anything other than an app the user configured reaching the bridge: another
  user account, a web page, or a connection without the bridge token; or a
  bridge call that skips the site permissions or confirmations.

Out of scope:

- A model that follows instructions found on a page _within_ the
  permissions the user granted. That is a known limit of browser agents; the
  permission system is the defence, and reports of a gap in it are welcome.
- Problems in the LLM server itself.

## Supported versions

Only the latest release gets fixes.
