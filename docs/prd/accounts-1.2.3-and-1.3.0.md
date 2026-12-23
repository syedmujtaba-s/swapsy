# PRD: safer switching (1.2.3) and account management (1.3.0)

Status: confirmed by the owner on 2026-12-23.

## Goal
Fix what can hurt a user today and make Swapsy findable (1.2.3), then add what the leading account switchers
have and Swapsy lacks (1.3.0): remove and rename, email, plan and usage per account, and chat history that does
not seem to vanish when an account is added. For people with two or more Claude Code accounts in VS Code.

## Scope

### 1.2.3: fixes and store page
1. **Safe first sign-in.** After "Add account…", a modal asks for the reload before signing in. Reason: Claude Code
   hands a sign-in to an already open chat, which still uses the previous account's folder, so signing in without
   the reload can replace the previous account's login.
2. **Switch message matches reality.** New chats use the chosen account right away (Claude Code 2.1.271 and later);
   open chats keep theirs until a reload. Say that, and keep "Reload Window" as an optional button.
3. **No lost variables.** `claudeCode.environmentVariables` written as an object is read as entries, not as empty.
   One shared rule for finding `CLAUDE_CONFIG_DIR` (last match wins, any letter case on Windows), as Claude Code does.
4. **Paths Claude Code accepts.** A leading `~` is expanded; any other path that is not absolute is refused with a message.
5. **A folder set by hand is kept.** If the active folder is not in the list, it is added under its folder name before
   switching away.
6. **"Not logged in" clears after sign-in.** Redraw when the window regains focus and on every click.
7. **Machine scope** for `claudeAccountSwitcher.accounts`, so a project's settings cannot redirect an account and
   Settings Sync does not carry folder paths to another computer.
8. **Store page.** Name stays "Swapsy"; "Claude Code Account Switcher" leads the description. More keywords, a screenshot, and short sections: what
   Swapsy touches, accounts have separate chats and settings, a switch applies to all windows, how to uninstall,
   unofficial and not affiliated.
9. **Release hygiene.** `CHANGELOG.md` in the package, `*.vsix` in `.gitignore`, `node test.js` before every version bump.

### 1.3.0: account management
1. **Remove and rename** as buttons on each account in the picker. Rename changes the label only. Remove takes the
   account off the list and says so: the folder and its login stay on disk. The active account and the
   default login have no remove button.
2. **Email, plan and usage per account** in the picker, and the active account's 5-hour percentage in the status bar.
   Read from the account info file Claude Code already keeps (`<folder>/.claude.json`, or `~/.claude.json` for the
   default login). Only the account's email and plan and the cached usage are read. A limit whose reset time has
   passed counts as 0%. The age of the numbers is always shown. If the cache belongs to another account, no usage is shown.
3. **Signed in on macOS** means the info file names an email, because the login is in the Keychain there. Elsewhere the
   login file still decides: a stale email must not skip the safe sign-in question.
4. **Shared history, asked once per new account.** "Share chats, skills and plugins with your main account?" Yes links
   `projects`, `skills`, `agents` and `plugins` from the default folder into the new one (directory junctions on
   Windows, no admin rights). Only in a folder Swapsy has just created. No keeps the account separate, and the
   message says that it starts with an empty chat list.

### Out of scope
- Calling the usage API with an account's login token. Anthropic's rules forbid third-party developers to "collect,
  store, or intermediate Claude.ai credentials or session tokens".
- A different account per window (owner's decision), switching automatically at a limit, notifications.
- Deleting account folders; sharing settings (except the chat retention value), instructions or MCP servers; linking into folders that already exist.
- Open VSX: next step after 1.3.0.

## Done means...

### 1.2.3
- [ ] After "Add account…" the only way forward is Reload Window or Cancel (which changes nothing), and the reason is on screen.
- [ ] Switching with the setting written as an object keeps every other variable (test).
- [ ] A lower-case `claude_config_dir` entry on Windows is replaced, not duplicated (test).
- [ ] `~/x` works; `x/y` is refused with a message (test).
- [ ] A hand-set folder appears in the list and survives a switch (test).
- [ ] "Not logged in" disappears after signing in, without a reload.
- [ ] The three existing accounts on the owner's machine still work after the scope change.
- [ ] The store shows the name "Swapsy" and a description that starts with "Claude Code Account Switcher".

### 1.3.0
- [ ] Rename and remove work from the picker; a test proves remove never touches the folder.
- [ ] Each account shows email, plan, 5-hour and weekly usage with their age; a passed reset time shows 0% (test).
- [ ] `.credentials.json` is never opened and there is no network code (checked by reading the diff).
- [ ] A new account with sharing on lists the old chats; with sharing off it starts empty, and the message said so.
- [ ] Deleting the shared links leaves the default account's chats in place (test).

## Decisions
| Question | Decision | Why |
|---|---|---|
| New account's history | Ask when adding | The main complaint in this field; work and personal chats must not mix by surprise |
| Accounts side by side | Keep one account for all windows | Owner's choice; simplest and predictable |
| Source of usage numbers | Account info file, not the API | The owner first chose the API. It breaks Anthropic's rules (see Out of scope), and the file is minutes old for the account in use |
| Remove and rename | Yes | 10 of the 12 leading competitors have it; reverses an earlier non-goal |
| Store name | "Swapsy" only, search words in the description | Owner wants it simple; accepted cost: a lower place in search |
| Releases | 1.2.3, then 1.3.0 | Fixes reach users first |

## Constraints
- Plain `extension.js`, no dependencies, no build step. Setting key and command id stay the same.
- Never delete or overwrite an account folder or a login; never drop the user's other environment variables.
- The info file can also contain secrets of the user's MCP servers: read only the named fields, never log the object.
- Rubric change that needs the owner's yes (section 2 of `docs/review-rubric.md`): remove "no rename/remove UI while
  settings.json covers it"; add "never opens login files and makes no network calls".

## Test plan (user behavior)
Isolated VS Code (own extensions and user-data folders, a temporary home folder), real Claude Code extension:
1. Add account "Test" → modal → Reload → the Claude panel shows the sign-in screen for the new folder.
2. Switch between two signed-out test folders with a chat panel open → new chat uses the new folder without a reload.
3. Put `{"HTTPS_PROXY": "x"}` as an object into the setting, switch twice → the proxy entry is still there.
4. 1.3.0: accounts with sample info files (fresh, stale, reset passed, wrong account) → correct picker lines.
5. 1.3.0: add with sharing on → chat list shows the default account's chats; remove the account → folder still there.
6. Owner, last: one real switch between Berry and CTB on the normal VS Code.
