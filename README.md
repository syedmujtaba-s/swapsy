# Swapsy

Claude Code Account Switcher: a status bar button that switches which account the Claude Code extension in VS Code uses.
Sign in once per account, then just switch.

![The account picker](docs/screenshot.png)

Needs the Claude Code extension. Works on Windows without WSL.
Unofficial: not made by, affiliated with or endorsed by the maker of Claude Code.

## What it touches

- Swapsy never opens, copies or deletes your login files. It only checks whether one exists, to show "Not logged in".
- No network calls, no telemetry, no dependencies. The whole extension is one short, readable file.
- It writes `CLAUDE_CONFIG_DIR` in the setting `claudeCode.environmentVariables`, its own account list, and creates
  empty account folders. Nothing else.

## Use

- Click the account button at the bottom right to see your accounts. The tick marks the active one.
- **Add account…** asks for a name (for example `Work`), creates its folder (`~/.claude-work`) and reloads the window.
  Then open the Claude panel and sign in. That login stays saved for that account.
- To switch, click the button and pick an account. New chats use it right away (Claude Code 2.1.271 or later);
  chats already open keep their account until you reload the window.

## Good to know

- **Each account is separate.** It has its own chats, settings, instructions, skills and MCP servers. If your chats seem
  to be gone after a switch, they are still in the other account: switch back and they return.
- **A switch applies to all open VS Code windows.**
- **Rename or remove an account** in the setting `claudeAccountSwitcher.accounts` (name -> full folder path). An empty
  path (`""`) means Claude Code's normal default login. Removing an account there keeps its folder and login on disk.
- **macOS:** switching is untested, and every account shows "Not logged in", because the login is in the
  Keychain. So every switch asks for a window reload there.
- **Uninstalling:** switch to Default first, or delete the `CLAUDE_CONFIG_DIR` entry from
  `claudeCode.environmentVariables`. Otherwise Claude Code stays on the last account. Account folders stay on disk.

## Install

In VS Code open Extensions (Ctrl+Shift+X), search **Swapsy** and click **Install**.

Installed an earlier `.vsix` (it shows as **Claude Account Switcher**)? Uninstall it first, or you get two buttons.
Your accounts are kept: they live in your settings.

Without the Marketplace: download the `.vsix` from [Releases](https://github.com/syedmujtaba-s/swapsy/releases/latest),
then in Extensions click the `...` menu and choose **Install from VSIX...**.
