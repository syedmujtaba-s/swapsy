# Swapsy

Claude Code account switcher: a status bar button that switches which account the Claude Code extension in VS Code uses.
Each account keeps its own login in its own folder, so you sign in once per account and then just switch.

Needs the Claude Code extension installed.

## Install

In VS Code open Extensions (Ctrl+Shift+X), search **Swapsy** and click **Install**.
An account button appears at the bottom right of the status bar.

Installed an earlier `.vsix` (it shows as **Claude Account Switcher** in Extensions)? Uninstall it first, or you get two buttons.
Your accounts are kept: they live in your settings, not in the extension.

Without the Marketplace: download the `.vsix` from [Releases](https://github.com/syedmujtaba-s/claude-account-switcher/releases/latest),
then in Extensions click the `...` menu, choose **Install from VSIX...** and pick the file.

## Use

- Click the account button to see your accounts. The tick marks the active one.
- On a fresh install, your current login is listed as **Default**.
- **Add account…** asks for a name (for example `Work`), creates its folder (`~/.claude-work`), and switches to it.
  Reload the window when asked, open the Claude panel and sign in. That login stays saved for that account.
- To switch later, click the button, pick the account, reload the window.

Accounts live in the setting `claudeAccountSwitcher.accounts` (name -> folder) if you want to rename or remove one.
An empty folder (`""`) means Claude Code's normal default login.

Made and tested on Windows. On a Mac switching works the same, but every account shows "Not logged in",
because macOS keeps the login in the Keychain instead of a file.
