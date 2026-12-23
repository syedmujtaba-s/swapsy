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
// ~/.claude.json.
const DEFAULT_LOGIN = path.join(os.homedir(), '.claude');

// The accounts exactly as saved, with a leading ~ spelled out: Claude Code ignores ~ paths.
function savedAccounts() {
  const saved = vscode.workspace.getConfiguration('claudeAccountSwitcher').get('accounts', {});
  return Object.fromEntries(
    Object.entries(saved).map(([label, dir]) => [
      label,
      String(dir || '').replace(/^~(?=$|[\\/])/, () => os.homedir()),
    ])
  );
}

// The saved accounts (just the default login on a fresh install) plus the one in use, if it is
// missing, such as a folder set by hand. Without that row, switching away would lose it.
function getAccounts() {
  const saved = savedAccounts();
  const accounts = Object.keys(saved).length ? saved : { Default: '' };
  const active = getActiveDir();
  if (!labelFor(accounts, active)) {
    let label = active ? path.basename(active) : 'Default';
    while (label in accounts) label += ' (2)';
    accounts[label] = active;
  }
  return accounts;
}

function saveAccounts(accounts) {
  return vscode.workspace
    .getConfiguration('claudeAccountSwitcher')
    .update('accounts', accounts, vscode.ConfigurationTarget.Global);
}

function labelFor(accounts, dir) {
  return Object.keys(accounts).find((label) => normalize(accounts[label]) === normalize(dir));
}

function folderFor(name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return path.join(os.homedir(), `.claude-${slug}`);
}

// Claude Code accepts a list of { name, value } and also a plain { NAME: value } object.
function getEnvVars() {
  const raw = vscode.workspace.getConfiguration(CLAUDE_SECTION).get(ENV_KEY, []);
  if (Array.isArray(raw)) return raw;
  return Object.entries(raw || {}).map(([name, value]) => ({ name, value }));
}

function isConfigDir(e) {
  if (!e) return false;
  const name = String(e.name);
  return (process.platform === 'win32' ? name.toUpperCase() : name) === CONFIG_DIR;
}

// As Claude Code reads it: paths that are not absolute are ignored, and the last entry left wins.
function getActiveDir() {
  const dirs = getEnvVars().filter(isConfigDir).map((e) => String(e.value || ''));
  return dirs.filter((dir) => path.isAbsolute(dir)).pop() || '';
}

function isLoggedIn(dir) {
  // macOS keeps the login in the Keychain; there the account named in the info file has to do.
  return (
    fs.existsSync(path.join(dir || DEFAULT_LOGIN, '.credentials.json')) ||
    (process.platform === 'darwin' && Boolean(readInfo(dir).email))
  );
}

// Claude Code's own info file: who is signed in, and the usage it last saw. It holds no login, but it
// can hold secrets of the user's MCP servers, so take only these fields and never log the rest.
function readInfo(dir) {
  try {
    const file = JSON.parse(fs.readFileSync(path.join(dir || os.homedir(), '.claude.json'), 'utf8'));
    const who = file.oauthAccount || {};
    const cache = file.cachedUsageUtilization || {};
    const known = who.accountUuid && cache.accountUuid === who.accountUuid && Number.isFinite(cache.fetchedAtMs);
    const usage = known ? cache.utilization : undefined;
    return {
      email: who.emailAddress,
      plan: who.planDisplayName || planFrom(who),
      session: usage ? percent(usage.five_hour) : undefined,
      week: usage ? percent(usage.seven_day) : undefined,
      age: Date.now() - cache.fetchedAtMs,
    };
  } catch (_) {
    return {};
  }
}

// claude_max + default_claude_max_5x -> Max 5x
function planFrom(who) {
  const type = String(who.organizationType || '').replace(/^claude_/, '');
  const size = /_(\d+x)$/.exec(who.organizationRateLimitTier || '');
  return type && type[0].toUpperCase() + type.slice(1) + (size ? ` ${size[1]}` : '');
}

// A limit whose reset time has passed starts again at 0.
function percent(limit) {
  if (!limit || typeof limit.utilization !== 'number') return undefined;
  return Date.parse(limit.resets_at) < Date.now() ? 0 : Math.round(limit.utilization);
}

function ago(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 48 * 60 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`;
}

function describe({ email, plan, session, week, age }) {
  const usage = [session !== undefined && `5h ${session}%`, week !== undefined && `week ${week}%`].filter(Boolean);
  return [email, plan, usage.length && `${usage.join(', ')} (${ago(age)})`].filter(Boolean).join(' · ');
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
  const others = getEnvVars().filter((e) => !isConfigDir(e));
  const next = dir ? [...others, { name: CONFIG_DIR, value: dir }] : others;

  await vscode.workspace
    .getConfiguration(CLAUDE_SECTION)
    .update(ENV_KEY, next, vscode.ConfigurationTarget.Global);
}

const reloadWindow = () => vscode.commands.executeCommand('workbench.action.reloadWindow');

// Claude Code hands a sign-in to a chat that is already open, and that chat still uses the previous
// account's folder. So an account without a login needs the reload first, agreed before anything changes.
async function confirmReload(label) {
  const choice = await vscode.window.showWarningMessage(
    `Switch to ${label} and reload this window?`,
    {
      modal: true,
      detail:
        'After the reload, sign in from the Claude panel in this window. Signing in without the reload can ' +
        'replace the login of the account you are using now.\n\nThe reload stops Claude work running in this window.',
    },
    'Reload Window'
  );
  return choice === 'Reload Window';
}

const RENAME = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Rename' };
const REMOVE = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Remove from the list (keeps the folder and login)' };

// showQuickPick has no way to react to a button on a row, so drive the picker by hand.
function showPicker(items) {
  return new Promise((resolve) => {
    const picker = vscode.window.createQuickPick();
    picker.title = 'Switch Claude account';
    picker.placeholder = 'Select the account the Claude Code extension should use';
    picker.items = items;
    picker.onDidAccept(() => {
      resolve({ item: picker.selectedItems[0] });
      picker.hide();
    });
    picker.onDidTriggerItemButton(({ item, button }) => {
      resolve({ item, button });
      picker.hide();
    });
    picker.onDidHide(() => {
      resolve({});
      picker.dispose();
    });
    picker.show();
  });
}

async function renameAccount(label) {
  const name = await vscode.window.showInputBox({
    title: `Rename "${label}"`,
    value: label,
    validateInput: (value) => {
      const n = value.trim();
      if (!n) return 'Type a name.';
      const taken = Object.keys(getAccounts()).some((l) => l !== label && l.toLowerCase() === n.toLowerCase());
      return taken ? `"${n}" is already used.` : undefined;
    },
  });
  if (!name || name.trim() === label) return;
  await saveAccounts(
    Object.fromEntries(Object.entries(getAccounts()).map(([l, dir]) => [l === label ? name.trim() : l, dir]))
  );
}

async function removeAccount(label, dir) {
  const choice = await vscode.window.showWarningMessage(
    `Remove "${label}" from the list?`,
    { modal: true, detail: `Nothing is deleted: the folder ${dir} and its login stay on this computer.` },
    'Remove'
  );
  if (choice !== 'Remove') return;
  const { [label]: _removed, ...rest } = getAccounts();
  await saveAccounts(rest);
}

async function pickAccount() {
  const host = checkHost();
  if (!host.ok) {
    vscode.window.showWarningMessage(`Swapsy: ${host.message}`);
    return;
  }

  const accounts = getAccounts();
  const labels = Object.keys(accounts);
  const activeLabel = labelFor(accounts, getActiveDir());
  const items = labels.map((label) => ({
    // The account in use and the default login always stay on the list.
    buttons: label === activeLabel || !accounts[label] ? [RENAME] : [RENAME, REMOVE],
    label: label === activeLabel ? `$(check) ${label}` : `$(blank) ${label}`,
    description: accounts[label] || 'default login, no CLAUDE_CONFIG_DIR',
    detail: [
      isLoggedIn(accounts[label]) ? null : 'Not logged in',
      describe(readInfo(accounts[label])),
    ]
      .filter(Boolean)
      .join(' · ') || undefined,
    account: label,
  }));
  items.push({ label: '', kind: vscode.QuickPickItemKind.Separator }, { label: '$(add) Add account…', add: true });

  const { item: picked, button } = await showPicker(items);
  if (!picked) return;
  if (button === RENAME) return renameAccount(picked.account);
  if (button === REMOVE) return removeAccount(picked.account, accounts[picked.account]);
  if (picked.add) return addAccount(accounts);
  if (picked.account === activeLabel) return;

  const label = picked.account;
  const dir = accounts[label];
  if (dir && !path.isAbsolute(dir)) {
    vscode.window.showWarningMessage(`Swapsy: "${label}" needs a full folder path in settings, not "${dir}".`);
    return;
  }

  const needsSignIn = !isLoggedIn(dir);
  if (needsSignIn && !(await confirmReload(label))) return;
  if (!(activeLabel in savedAccounts())) await saveAccounts(accounts);
  await setAccount(label, dir);
  if (needsSignIn) return reloadWindow();

  const choice = await vscode.window.showInformationMessage(
    `Claude account set to ${label}. New chats use it; chats already open keep their account until you reload the window.`,
    'Reload Window'
  );
  if (choice === 'Reload Window') await reloadWindow();
}

// Every account folder has its own chats, which looks as if they vanished. Offer to use the main ones.
const SHARED = ['projects', 'skills', 'agents', 'plugins'];

async function askShare(label) {
  const picked = await vscode.window.showQuickPick(
    [
      {
        label: '$(link) Share with the default login',
        description: '~/.claude',
        detail: 'Same chats, skills, agents and plugins. Good if both are your own accounts.',
        share: true,
      },
      {
        label: '$(lock) Keep separate',
        detail: 'Starts with an empty chat list. Good for keeping work and personal apart.',
        share: false,
      },
    ],
    { title: `Add ${label}: chats and skills`, placeHolder: 'Logins always stay separate' }
  );
  return picked && picked.share;
}

// Fills a folder made just now. If anything fails, it is taken back so that a retry starts clean.
function linkShared(dir) {
  const made = [];
  try {
    // Claude Code deletes chats older than cleanupPeriodDays, a setting each account has for itself. Without
    // this copy the new account would apply the default of 30 days to the main account's chats.
    const settings = path.join(DEFAULT_LOGIN, 'settings.json');
    const { cleanupPeriodDays } = fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8').replace(/^\uFEFF/, '')) : {};
    if (cleanupPeriodDays !== undefined) {
      const copy = path.join(dir, 'settings.json');
      fs.writeFileSync(copy, JSON.stringify({ cleanupPeriodDays }, null, 2), { flag: 'wx' });
      made.push(copy);
    }
    for (const name of SHARED) {
      const main = path.join(DEFAULT_LOGIN, name);
      if (!fs.existsSync(main)) continue;
      // A junction needs no admin rights on Windows; other systems ignore the type.
      fs.symlinkSync(main, path.join(dir, name), 'junction');
      made.push(path.join(dir, name));
    }
  } catch (e) {
    // unlink removes a link, never what it points to; rmdir only removes an empty folder.
    made.forEach((p) => fs.unlinkSync(p));
    try {
      fs.rmdirSync(dir);
    } catch (_) {
      // Something else is in there by now; leave it.
    }
    // The parser quotes the file in its message, and settings can hold keys.
    const why = e instanceof SyntaxError ? '~/.claude/settings.json is not valid JSON.' : e.message;
    throw new Error(`Swapsy could not share the chats, so nothing was added. ${why}`);
  }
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
  // Links only ever go into a folder made here, never into one that already holds something.
  const isNew = !fs.existsSync(dir);
  const share = isNew && fs.existsSync(path.join(DEFAULT_LOGIN, 'projects')) ? await askShare(label) : false;
  if (share === undefined) return;
  if (!(await confirmReload(label))) return;
  fs.mkdirSync(dir, { recursive: true });
  if (share) linkShared(dir);
  await saveAccounts({ ...getAccounts(), [label]: dir });
  await setAccount(label, dir);
  await reloadWindow();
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

    const dir = getActiveDir();
    const label = labelFor(getAccounts(), dir);
    const loggedIn = isLoggedIn(dir);
    const info = readInfo(dir);
    const used = info.session === undefined ? '' : ` ${info.session}%`;
    item.text = `$(account) ${label}${loggedIn ? used : ' $(alert)'}`;
    item.tooltip =
      `Claude Code account: ${label}\n${dir || 'default login, no CLAUDE_CONFIG_DIR'}\n` +
      [loggedIn ? '' : 'Not logged in yet.', describe(info)].filter(Boolean).map((line) => `${line}\n`).join('') +
      'Click to switch';
    item.backgroundColor = undefined;
    item.show();
  };

  render();
  // Claude Code refreshes the usage numbers in its info file; pick them up once a minute.
  const timer = setInterval(render, 60000);

  context.subscriptions.push(
    item,
    { dispose: () => clearInterval(timer) },
    vscode.commands.registerCommand('claudeAccountSwitcher.switch', () => {
      render();
      return pickAccount();
    }),
    // Signing in happens in the browser and changes no setting; redraw when the window is back in focus.
    vscode.window.onDidChangeWindowState(render),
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
