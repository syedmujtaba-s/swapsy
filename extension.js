const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CLAUDE_EXT_ID = 'anthropic.claude-code';
const CLAUDE_SECTION = 'claudeCode';
const ENV_KEY = 'environmentVariables';
const CONFIG_DIR = 'CLAUDE_CONFIG_DIR';

// Paths arrive from settings, the VS Code API, and disk. Compare on a level field.
function normalize(p) {
  return String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

// An empty path means Claude Code's own default: no CLAUDE_CONFIG_DIR at all. Setting it to
// ~/.claude is not the same, Claude Code would then read ~/.claude/.claude.json instead of
// ~/.claude.json. With nothing configured, list that default so a fresh install can go back to it.
const DEFAULT_LOGIN = path.join(os.homedir(), '.claude');

function getAccounts() {
  const accounts = vscode.workspace.getConfiguration('claudeAccountSwitcher').get('accounts', {});
  return Object.keys(accounts).length ? accounts : { Default: '' };
}

function folderFor(name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return path.join(os.homedir(), `.claude-${slug}`);
}

function getEnvVars() {
  const raw = vscode.workspace.getConfiguration(CLAUDE_SECTION).get(ENV_KEY, []);
  return Array.isArray(raw) ? raw : [];
}

function getActiveDir() {
  const entry = getEnvVars().find((e) => e && e.name === CONFIG_DIR);
  return entry ? entry.value : undefined;
}

function getActiveLabel() {
  const active = normalize(getActiveDir());
  const accounts = getAccounts();
  return Object.keys(accounts).find((label) => normalize(accounts[label]) === active);
}

function isLoggedIn(dir) {
  try {
    return fs.existsSync(path.join(dir || DEFAULT_LOGIN, '.credentials.json'));
  } catch (_) {
    return false;
  }
}

// This extension steers Anthropic's extension through one setting it happens to
// contribute. If a future version renames or drops that setting, say so loudly
// rather than flipping a key nobody reads.
function checkHost() {
  const ext = vscode.extensions.getExtension(CLAUDE_EXT_ID);
  if (!ext) return { ok: false, reason: 'missing', message: `${CLAUDE_EXT_ID} is not installed.` };

  const config = ext.packageJSON && ext.packageJSON.contributes && ext.packageJSON.contributes.configuration;
  const blocks = Array.isArray(config) ? config : config ? [config] : [];
  const declares = blocks.some(
    (b) => b && b.properties && Object.prototype.hasOwnProperty.call(b.properties, `${CLAUDE_SECTION}.${ENV_KEY}`)
  );

  if (!declares) {
    return {
      ok: false,
      reason: 'setting-gone',
      message:
        `The Claude Code extension (v${ext.packageJSON.version}) no longer declares ` +
        `"${CLAUDE_SECTION}.${ENV_KEY}". Account switching via this button will not work until ` +
        `it is pointed at the new setting. Check whether Claude Code now has built-in account switching.`,
    };
  }
  return { ok: true, version: ext.packageJSON.version };
}

async function setAccount(label, dir) {
  // Preserve any other env vars the user set; only swap CLAUDE_CONFIG_DIR (removed for the default).
  const others = getEnvVars().filter((e) => !e || e.name !== CONFIG_DIR);
  const next = dir ? [...others, { name: CONFIG_DIR, value: dir }] : others;

  await vscode.workspace
    .getConfiguration(CLAUDE_SECTION)
    .update(ENV_KEY, next, vscode.ConfigurationTarget.Global);

  // Claude Code's own Sign in screen logs in with this env, so the login lands in `dir`.
  const signIn = isLoggedIn(dir) ? '' : ' Then sign in from the Claude panel; the login is saved to this account.';

  // The Claude extension reads CLAUDE_CONFIG_DIR only when it spawns its process,
  // so the switch is inert until the window reloads.
  const choice = await vscode.window.showInformationMessage(
    `Claude account set to ${label}. Reload the window to apply it.${signIn}`,
    'Reload Window',
    'Later'
  );
  if (choice === 'Reload Window') {
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
  }
}

async function pickAccount() {
  const host = checkHost();
  if (!host.ok) {
    vscode.window.showWarningMessage(`Claude Account Switcher: ${host.message}`);
    return;
  }

  const accounts = getAccounts();
  const labels = Object.keys(accounts);
  const activeLabel = getActiveLabel();
  const items = labels.map((label) => ({
    label: label === activeLabel ? `$(check) ${label}` : `$(blank) ${label}`,
    description: accounts[label] || 'default login, no CLAUDE_CONFIG_DIR',
    detail: [
      label === activeLabel ? 'Currently active' : null,
      isLoggedIn(accounts[label]) ? null : 'Not logged in',
    ]
      .filter(Boolean)
      .join(' · ') || undefined,
    account: label,
  }));
  items.push({ label: '', kind: vscode.QuickPickItemKind.Separator }, { label: '$(add) Add account…', add: true });

  const picked = await vscode.window.showQuickPick(items, {
    title: 'Switch Claude account',
    placeHolder: 'Select the account the Claude Code extension should use',
  });
  if (!picked) return;
  if (picked.add) return addAccount(accounts);
  if (picked.account === activeLabel) return;

  await setAccount(picked.account, accounts[picked.account]);
}

// A new account is just a new CLAUDE_CONFIG_DIR: save it, switch to it, and the
// first launch asks for sign-in.
async function addAccount(accounts) {
  const name = await vscode.window.showInputBox({
    title: 'Add Claude account',
    placeHolder: 'Account name, e.g. Work',
    validateInput: (value) => {
      const n = value.trim();
      if (!/[a-z0-9]/i.test(n)) return 'Use at least one English letter or number (it names the folder).';
      const dir = folderFor(n);
      const taken = Object.keys(accounts).find(
        (l) => l.toLowerCase() === n.toLowerCase() || normalize(accounts[l]) === normalize(dir)
      );
      if (taken) return `Already used by "${taken}".`;
      if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) return `A file is in the way: ${dir}`;
      return { message: `Login will be saved in ${dir}`, severity: vscode.InputBoxValidationSeverity.Info };
    },
  });
  if (!name) return;

  const label = name.trim();
  const dir = folderFor(label);
  fs.mkdirSync(dir, { recursive: true });
  await vscode.workspace
    .getConfiguration('claudeAccountSwitcher')
    .update('accounts', { ...accounts, [label]: dir }, vscode.ConfigurationTarget.Global);
  await setAccount(label, dir);
}

function activate(context) {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  item.command = 'claudeAccountSwitcher.switch';

  const render = () => {
    const host = checkHost();

    if (!host.ok && host.reason === 'missing') {
      item.hide();
      return;
    }

    if (!host.ok) {
      item.text = '$(warning) Claude: switcher broken';
      item.tooltip = host.message;
      item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
      item.show();
      return;
    }

    const label = getActiveLabel();
    const dir = getActiveDir();

    if (label) {
      const warn = isLoggedIn(dir) ? '' : ' $(alert)';
      item.text = `$(account) ${label}${warn}`;
      item.tooltip =
        `Claude Code account: ${label}\n${dir || 'default login, no CLAUDE_CONFIG_DIR'}\n` +
        (isLoggedIn(dir) ? '' : 'Not logged in yet.\n') +
        'Click to switch';
      item.backgroundColor = undefined;
    } else if (dir) {
      item.text = '$(account) Claude: ?';
      item.tooltip = `CLAUDE_CONFIG_DIR points somewhere unrecognized:\n${dir}\nClick to switch`;
      item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
      item.text = '$(account) Claude: default';
      item.tooltip =
        'No CLAUDE_CONFIG_DIR set — the Claude extension uses its default account.\nClick to switch';
      item.backgroundColor = undefined;
    }
    item.show();
  };

  render();

  context.subscriptions.push(
    item,
    vscode.commands.registerCommand('claudeAccountSwitcher.switch', pickAccount),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration(`${CLAUDE_SECTION}.${ENV_KEY}`) ||
        e.affectsConfiguration('claudeAccountSwitcher.accounts')
      ) {
        render();
      }
    }),
    // A Claude Code update can install a new version mid-session; re-check the host.
    vscode.extensions.onDidChange(render)
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
