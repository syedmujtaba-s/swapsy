# Swapsy

Claude Code Account Switcher: a status bar button that switches which account the Claude Code extension in VS Code uses.
Sign in once per account, then just switch.

![Switching accounts with Swapsy](docs/guide/switch.gif)

Needs the Claude Code extension. Works on Windows without WSL.
Unofficial: not made by, affiliated with or endorsed by the maker of Claude Code.

## What it touches

- Swapsy never opens, copies or deletes your login files. It only checks whether one exists, to show "Not logged in".
- No network calls, no telemetry, no dependencies. The whole extension is one readable file.
- It reads your email, plan and last known usage from the info file Claude Code keeps on your computer (`.claude.json`).
- It writes `CLAUDE_CONFIG_DIR` in the setting `claudeCode.environmentVariables` and its own account list, and creates
  account folders. If you choose to share, it also puts links to the default login's folders into the new one and copies
  one value: how long chats are kept (`cleanupPeriodDays`). Nothing else.

## Step by step

### 1. Find the button

After installing, look at the bottom right of VS Code. The button shows the account in use and how much of its 5-hour
limit is used. Your current login is listed as **Default**.

### 2. Add an account

Click the button, choose **Add account…** and type a name, for example `Work`.

![Typing a name for the new account](docs/guide/add-name.png)

### 3. Share your chats, or keep them separate

![Share chats with the default login or keep them separate](docs/guide/add-share.png)

- **Share with the default login:** the new account sees the same chats, skills, agents and plugins as your normal
  login (`~/.claude`).
- **Keep separate:** the new account starts with an empty chat list.

This question is skipped if the default login has no chats yet, or if the account's folder already exists. An existing
folder is used as it is.

### 4. Reload

Click **Reload Window**. Do this before signing in, so the new login lands in the new account.

![The reload question](docs/guide/add-reload.png)

### 5. Sign in once

Open the Claude panel and sign in with the other account. The warning sign next to the name goes away, and the login
stays saved.

![Signing in from the Claude panel](docs/guide/sign-in.png)

### 6. Switch

Click the button and pick an account. No reload needed: new chats use it right away (Claude Code 2.1.271 or later), and
chats already open keep their account until you reload the window.

![The account list with email, plan and usage](docs/guide/accounts.png)

### 7. Rename or remove

Point at an account and use the pencil or the bin. Removing only takes it off the list: its folder and login stay on
your computer. The account in use and the default login cannot be removed.

## Good to know

- **Chats seem to be gone?** They are in the account you had before. Switch back and they return. Sharing can only be
  chosen when an account is added.
- **Settings, instructions and MCP servers are always separate**, also when you share. A shared plugin may need to be
  turned on again in the new account.
- **Shared chats are shared for real.** If you continue one in another account, that account gets its whole content.
  Keep accounts separate if one of them belongs to a company.
- **Old chats are deleted by Claude Code** after `cleanupPeriodDays` (30 by default), set per account in its
  `settings.json`. With shared chats the shortest value wins, so if you change it, change it in every sharing account.
- **Usage is the last value Claude Code saw on this computer**, with its age. A limit whose reset time has passed shows 0%.
- **A switch applies to all open VS Code windows.**
- **By hand:** the list is the setting `claudeAccountSwitcher.accounts` (name -> full folder path). An empty path (`""`)
  means Claude Code's normal default login.
- **macOS** is untested.
- **Uninstalling:** switch to Default first, or delete the `CLAUDE_CONFIG_DIR` entry from
  `claudeCode.environmentVariables`. Otherwise Claude Code stays on the last account. Account folders stay on disk.

## Install

In VS Code open Extensions (Ctrl+Shift+X), search **Swapsy** and click **Install**.

Installed an earlier `.vsix` (it shows as **Claude Account Switcher**)? Uninstall it first, or you get two buttons.
Your accounts are kept: they live in your settings.

Without the Marketplace: download the `.vsix` from [Releases](https://github.com/syedmujtaba-s/swapsy/releases/latest),
then in Extensions click the `...` menu and choose **Install from VSIX...**.
