<img src="assets/logo.png" width="88" alt="Browser Test Live View icon">

# Browser Test Live View for AI Agents

**See what AI agents are actually doing in browser tests, so you're never caught off guard.**

Works with [Playwright](https://playwright.dev), in Claude Code, Codex, Grok Build, GitHub Copilot, OpenCode and other agents that support skills.

[![MIT license](https://img.shields.io/badge/license-MIT-2f7d62)](LICENSE)
[![Agent Skill](https://img.shields.io/badge/agent-skill-1c1e20)](skills/browser-test-live-view/SKILL.md)
[![Playwright CLI 0.1.20 or newer](https://img.shields.io/badge/playwright--cli-0.1.20%2B-1c1e20)](https://github.com/microsoft/playwright-cli)
[![Node.js 22 or newer](https://img.shields.io/badge/node-22%2B-1c1e20)](https://nodejs.org)

![Claude tests a shop checkout. It works on desktop, but on a phone an app bar covers the Pay button.](docs/demo.webp)

<sub>The page, the test and the error are a real recording. The terminal, the window frames and the bar are recreated.</sub>

When an agent says "I tested it and it works", you usually have to take its word for it. With this skill, a window opens by itself and shows you the real page, every click and every failure, as it happens.

## Install

In Claude Code:

```
/plugin marketplace add itsdsd/browser-test-live-view
/plugin install browser-test-live-view@itsdsd
```

<details>
<summary><b>Codex, Grok Build, GitHub Copilot, Gemini CLI, OpenCode and others</b></summary>

**Codex**

```
codex plugin marketplace add itsdsd/browser-test-live-view
codex plugin add browser-test-live-view@itsdsd
```

**Grok Build**

```
grok plugin install https://github.com/itsdsd/browser-test-live-view
```

**GitHub Copilot CLI** (you need to allow `playwright-cli` when it asks)

```
copilot plugin marketplace add itsdsd/browser-test-live-view
copilot plugin install browser-test-live-view@itsdsd
```

**Gemini CLI** (Google no longer supports it for personal accounts)

```
gemini extensions install https://github.com/itsdsd/browser-test-live-view
```

**OpenCode, or several agents at once.** This uses the third-party [skills](https://github.com/vercel-labs/skills) installer. Pick this or a plugin above, not both.

```
npx skills add itsdsd/browser-test-live-view -g -y
```

</details>

Then start a new session and ask for a test as usual:

```
Test localhost:3000 on desktop and phone.
```

You need [Node.js](https://nodejs.org) 22 or newer. If Playwright or a browser is missing, your agent asks before installing it.

## What you get

- **The real page, live**, at desktop and phone size.
- **Clicks, keys and typing.** You see the pointer move, shortcuts such as `Ctrl` `V`, and the name of the field being typed in.
- **Take control.** Press the button to click, type and scroll yourself, then give it back. The agent is told to wait, and gets a list of what you did.
- **Honest reports.** The agent is told to say what it checked, what failed and what it skipped.
- **Failures stay on screen.** If a test fails, the last picture stays up for 10 minutes.
- **Out of your way.** On Windows and Mac the window stays in the background while you're busy in another app. Closing it never stops the test.
- **No extra tokens for the picture.** It goes straight to your screen, not to the agent.

Don't want the window? Say "live view off", and "live view on" to bring it back.

## Privacy

There's no tracking and no account, and the skill sends nothing to us. You can [read the code](skills/browser-test-live-view) before installing.

- **What you type in control:** the list the agent gets names the field, never your text. The agent can still see whatever is visible on the page.
- **What it runs:** `playwright-cli` for the hidden test browser, and Chrome, Edge or Chromium for the window. On Windows and Mac it also checks which app is in front, so it doesn't cover your work.
- **What it opens:** three ports that only your own computer can reach, while a test is running. Other programs on that computer could connect to the test browser, so don't use it on a computer you share.
- **What it saves:** settings, logs and page snapshots in `.browser-test-live-view` in your home folder. Snapshots older than a day are deleted the next time you test.
- **What it installs, only if you say yes:** Playwright CLI from npm, or Chromium through Playwright. For Chrome, it only opens Google's download page.

## Good to know

- Tested on Windows 11 and Linux Mint, with Claude Code, Codex, Grok Build and OpenCode. It also supports Mac, where the latest version is due a recheck. On Linux the window always opens in front.
- If your agent runs in a sandbox, as Codex does, allow it to start the browser when it asks. Otherwise the live view can't open.
- It shows tests your agent runs through this skill, not `npx playwright test`, Playwright MCP or CI runs. Big jobs of about 10 pages or more run hidden.
- The window shows whatever is being tested, including private pages. Keep that in mind when you share your screen.
- Testing a live website can count as visits in its analytics.
- To watch many browsers at once, use Playwright's own viewer, `playwright-cli show`.

**Something broke?** Ask your agent: "The live view window didn't work. Read viewer.log in .browser-test-live-view/live-view in my home folder and find the cause."

<details>
<summary><b>Update</b></summary>

Run this in a terminal, then start a new session:

| Agent | Command |
|---|---|
| Claude Code | `claude plugin marketplace update itsdsd` then `claude plugin update browser-test-live-view@itsdsd` |
| Codex | `codex plugin marketplace upgrade itsdsd` then `codex plugin add browser-test-live-view@itsdsd` |
| Grok Build | `grok plugin update browser-test-live-view` |
| GitHub Copilot CLI | `copilot plugin update browser-test-live-view@itsdsd` |
| Gemini CLI | `gemini extensions update browser-test-live-view` |
| skills installer | `npx skills update browser-test-live-view -g` |

In Claude Code you can also make it automatic: type `/plugin`, open **Marketplaces**, choose **itsdsd** and turn on auto-update.

</details>

<details>
<summary><b>Remove</b></summary>

Use your agent's own plugin command, or `npx skills remove browser-test-live-view -g` if you used the skills installer. To clear saved settings, delete the `.browser-test-live-view` folder in your home folder.

</details>

---

[MIT license](LICENSE). The bar uses the [Geist](https://github.com/vercel/geist-font) font, under the [SIL Open Font License](skills/browser-test-live-view/scripts/geist-LICENSE.txt). Not affiliated with Microsoft or the Playwright team.
