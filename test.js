// Self-check: node test.js. Runs the real extension against a fake vscode module.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'switcher-home-'));
process.env.USERPROFILE = process.env.HOME = home;

const settings = { 'claudeCode.environmentVariables': [{ name: 'OTHER', value: 'x' }] };
const ui = { pick: null, input: null, validate: null, info: [], warn: [], answer: undefined, reloads: 0, share: undefined };
const subscriptions = [];
let item;
let focus;
let command;

const vscode = {
  StatusBarAlignment: { Right: 2 },
  ConfigurationTarget: { Global: 1 },
  QuickPickItemKind: { Separator: -1 },
  InputBoxValidationSeverity: { Info: 1 },
  ThemeColor: class {},
  ThemeIcon: class {},
  workspace: {
    getConfiguration: (section) => ({
      get: (key, dflt) => settings[`${section}.${key}`] ?? dflt,
      update: async (key, value) => { settings[`${section}.${key}`] = value; },
    }),
    onDidChangeConfiguration: () => ({}),
  },
  extensions: {
    getExtension: () => ({
      packageJSON: { version: 'test', contributes: { configuration: { properties: { 'claudeCode.environmentVariables': {} } } } },
    }),
    onDidChange: () => ({}),
  },
  window: {
    createStatusBarItem: () => (item = { show() {}, hide() {} }),
    onDidChangeWindowState: (fn) => (focus = fn),
    // ui.pick returns a row, or { item, button } to press a button on a row.
    createQuickPick: () => {
      const on = {};
      return {
        onDidAccept: (fn) => (on.accept = fn),
        onDidTriggerItemButton: (fn) => (on.button = fn),
        onDidHide: (fn) => (on.hide = fn),
        show() {
          const picked = ui.pick(this.items);
          if (picked && picked.button) return on.button(picked);
          this.selectedItems = [picked];
          return picked ? on.accept() : on.hide();
        },
        hide() { on.hide(); },
        dispose() {},
      };
    },
    showQuickPick: async (items) => items.find((i) => i.share === ui.share),
    showInputBox: async (opts) => { ui.validate = opts.validateInput; return ui.input; },
    showInformationMessage: async (msg) => { ui.info.push(msg); return undefined; },
    showWarningMessage: async (msg) => { ui.warn.push(msg); return ui.answer; },
  },
  commands: {
    registerCommand: (_id, fn) => (command = fn),
    executeCommand: async (id) => { if (id === 'workbench.action.reloadWindow') ui.reloads++; },
  },
};

const load = Module._load;
Module._load = (req, ...rest) => (req === 'vscode' ? vscode : load(req, ...rest));
require('./extension').activate({ subscriptions });

(async () => {
  // Fresh install: only Default (~/.claude) plus the add button.
  let shown;
  ui.pick = (items) => { shown = items; return items.find((i) => i.add); };
  ui.input = '  My Work ';
  const before = JSON.stringify(settings);
  await command();
  assert.strictEqual(JSON.stringify(settings), before, 'cancelling the reload changes nothing');
  assert.ok(!fs.existsSync(path.join(home, '.claude-my-work')), 'cancelling creates no folder');
  ui.answer = 'Reload Window';
  await command();
  assert.strictEqual(ui.reloads, 1);

  // Default is Claude Code's own login, ticked while CLAUDE_CONFIG_DIR is unset.
  assert.deepStrictEqual(shown.filter((i) => i.account).map((i) => i.label), ['$(check) Default']);
  assert.strictEqual(ui.validate('default'), 'Already used by "Default".');
  fs.writeFileSync(path.join(home, '.claude-blocked'), '');
  assert.match(ui.validate('blocked'), /A file is in the way/);
  assert.strictEqual(ui.validate('My Work').message, `Login will be saved in ${path.join(home, '.claude-my-work')}`);
  assert.match(ui.validate(' -- '), /at least one English letter/);

  const dir = path.join(home, '.claude-my-work');
  assert.ok(fs.existsSync(dir), 'account folder created');
  assert.deepStrictEqual(settings['claudeAccountSwitcher.accounts'], { Default: '', 'My Work': dir });
  assert.deepStrictEqual(settings['claudeCode.environmentVariables'], [
    { name: 'OTHER', value: 'x' },
    { name: 'CLAUDE_CONFIG_DIR', value: dir },
  ]);

  // Signing in changes no setting; coming back to the window clears the warning.
  focus();
  assert.match(item.text, /My Work \$\(alert\)/);
  fs.writeFileSync(path.join(dir, '.credentials.json'), 'secret');
  focus();
  assert.strictEqual(item.text, '$(account) My Work');

  // The new account is now active, and "my-work" would reuse its folder.
  ui.pick = (items) => { shown = items; };
  await command();
  assert.match(shown.find((i) => i.account === 'My Work').label, /check/);
  ui.pick = (items) => items.find((i) => i.add);
  ui.input = undefined;
  await command();
  assert.strictEqual(ui.validate('my-work'), 'Already used by "My Work".');

  // An account that is already signed in switches without a forced reload.
  fs.mkdirSync(path.join(home, '.claude'));
  fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), '');
  // Switching back to Default removes CLAUDE_CONFIG_DIR and keeps the other env vars.
  ui.pick = (items) => items.find((i) => i.account === 'Default');
  await command();
  assert.deepStrictEqual(settings['claudeCode.environmentVariables'], [{ name: 'OTHER', value: 'x' }]);
  assert.strictEqual(ui.reloads, 1);
  assert.match(ui.info.pop(), /set to Default\. New chats use it/);

  // The object form keeps its other variables, and a folder set by hand is adopted, not lost.
  const byHand = path.join(home, 'by-hand');
  settings['claudeCode.environmentVariables'] = { PROXY: 'p', CLAUDE_CONFIG_DIR: byHand };
  focus();
  assert.match(item.text, /by-hand/);
  await command();
  assert.deepStrictEqual(settings['claudeCode.environmentVariables'], [{ name: 'PROXY', value: 'p' }]);
  assert.strictEqual(settings['claudeAccountSwitcher.accounts']['by-hand'], byHand);

  // The last entry wins; on Windows any letter case counts, and none is left behind.
  settings['claudeCode.environmentVariables'] = [
    { name: 'CLAUDE_CONFIG_DIR', value: byHand },
    { name: process.platform === 'win32' ? 'claude_config_dir' : 'CLAUDE_CONFIG_DIR', value: dir },
  ];
  focus();
  assert.strictEqual(item.text, '$(account) My Work');
  await command();
  assert.deepStrictEqual(settings['claudeCode.environmentVariables'], []);

  // An entry Claude Code would ignore does not hide the valid one before it. With no saved accounts,
  // a folder set by hand is listed next to Default.
  settings['claudeAccountSwitcher.accounts'] = {};
  settings['claudeCode.environmentVariables'] = [
    { name: 'CLAUDE_CONFIG_DIR', value: byHand },
    { name: 'CLAUDE_CONFIG_DIR', value: 'not/absolute' },
  ];
  ui.pick = (items) => { shown = items; };
  await command();
  assert.deepStrictEqual(shown.filter((i) => i.account).map((i) => i.account), ['Default', 'by-hand']);
  settings['claudeCode.environmentVariables'] = [];

  // ~ is spelled out; any other path that is not absolute is refused.
  settings['claudeAccountSwitcher.accounts'] = { Default: '', Tilde: '~/.claude-my-work', Bad: 'x/y' };
  ui.pick = (items) => items.find((i) => i.account === 'Tilde');
  await command();
  assert.strictEqual(path.normalize(settings['claudeCode.environmentVariables'][0].value), dir);
  ui.pick = (items) => items.find((i) => i.account === 'Bad');
  await command();
  assert.match(ui.warn.pop(), /needs a full folder path/);
  assert.strictEqual(settings['claudeCode.environmentVariables'].length, 1);

  // Adding asks about sharing once there are chats to share. Escape stops, sharing links, separate does not.
  const mainChats = path.join(home, '.claude', 'projects');
  fs.mkdirSync(mainChats);
  fs.writeFileSync(path.join(mainChats, 'chat'), 'hello');
  const addOne = async (name, share) => {
    ui.pick = (items) => items.find((i) => i.add);
    ui.input = name;
    ui.share = share;
    await command();
    return path.join(home, `.claude-${name.toLowerCase()}`);
  };
  assert.ok(!fs.existsSync(await addOne('Shared', undefined)), 'escape adds nothing');
  const shared = await addOne('Shared', true);
  assert.strictEqual(fs.readFileSync(path.join(shared, 'projects', 'chat'), 'utf8'), 'hello');
  assert.deepStrictEqual(fs.readdirSync(shared), ['projects']);
  assert.deepStrictEqual(fs.readdirSync(await addOne('Apart', false)), []);

  // The main account's chat retention comes along, or its old chats would be deleted. Nothing else does.
  const mainSettings = path.join(home, '.claude', 'settings.json');
  fs.writeFileSync(mainSettings, '{"cleanupPeriodDays":3650,"env":{"KEY":"x"}}');
  const kept = await addOne('Kept', true);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(kept, 'settings.json'), 'utf8')), { cleanupPeriodDays: 3650 });

  // A failure, before or halfway through linking, adds nothing and leaves nothing behind.
  const listed = JSON.stringify(settings);
  fs.writeFileSync(mainSettings, '{broken');
  await assert.rejects(addOne('Broken', true), /nothing was added\. ~\/\.claude\/settings\.json is not valid JSON\.$/);
  assert.ok(!fs.existsSync(path.join(home, '.claude-broken')));
  fs.writeFileSync(mainSettings, '{"cleanupPeriodDays":99}');
  fs.mkdirSync(path.join(home, '.claude', 'skills'));
  const link = fs.symlinkSync;
  fs.symlinkSync = (from, to, type) => { if (/skills$/.test(to)) throw new Error('no'); return link(from, to, type); };
  await assert.rejects(addOne('Halfway', true), /nothing was added/);
  fs.symlinkSync = link;
  assert.ok(!fs.existsSync(path.join(home, '.claude-halfway')));
  assert.strictEqual(JSON.stringify(settings), listed);
  assert.ok(fs.existsSync(path.join(mainChats, 'chat')));

  // Email, plan and usage: fresh, reset already passed, another account's cache, unreadable file.
  const info = (over) => JSON.stringify({
    oauthAccount: { accountUuid: 'a', emailAddress: 'me@example.com', organizationType: 'claude_max', organizationRateLimitTier: 'default_claude_max_5x' },
    cachedUsageUtilization: {
      accountUuid: 'a',
      fetchedAtMs: Date.now() - 6 * 60000,
      utilization: {
        five_hour: { utilization: 42.4, resets_at: new Date(Date.now() - 1000).toISOString() },
        seven_day: { utilization: 12, resets_at: new Date(Date.now() + 9e6).toISOString() },
      },
      ...over,
    },
  });
  const detail = async (text) => {
    fs.writeFileSync(path.join(shared, '.claude.json'), text);
    ui.pick = (items) => { shown = items; };
    await command();
    return shown.find((i) => i.account === 'Shared').detail;
  };
  assert.strictEqual(await detail(info()), 'Not logged in · me@example.com · Max 5x · 5h 0%, week 12% (6 min ago)');
  assert.strictEqual(await detail(info({ accountUuid: 'b' })), 'Not logged in · me@example.com · Max 5x');
  assert.strictEqual(await detail(info({ fetchedAtMs: undefined })), 'Not logged in · me@example.com · Max 5x');
  assert.strictEqual(await detail('{'), 'Not logged in');

  // Rename changes the label only. Remove leaves folder, login and main chats alone, and is not
  // offered for the account in use or the default login.
  const press = (label, n) => { ui.pick = (items) => { const i = items.find((x) => x.account === label); return { item: i, button: i.buttons[n] }; }; };
  press('Shared', 0);
  ui.input = 'Client';
  await command();
  assert.strictEqual(ui.validate('apart'), '"apart" is already used.');
  assert.strictEqual(settings['claudeAccountSwitcher.accounts'].Client, shared);
  assert.ok(!('Shared' in settings['claudeAccountSwitcher.accounts']));
  press('Client', 1);
  ui.answer = undefined;
  await command();
  assert.ok('Client' in settings['claudeAccountSwitcher.accounts'], 'cancel keeps it');
  ui.answer = 'Remove';
  await command();
  assert.ok(!('Client' in settings['claudeAccountSwitcher.accounts']));
  assert.ok(fs.existsSync(path.join(shared, '.claude.json')));
  ui.pick = (items) => { shown = items; };
  await command();
  assert.deepStrictEqual(shown.filter((i) => i.account && i.buttons.length === 1).map((i) => i.account), ['Default', 'Kept']);

  // Deleting a shared folder by hand removes the link, not the main account's chats.
  fs.rmSync(shared, { recursive: true });
  assert.ok(fs.existsSync(path.join(mainChats, 'chat')));

  // No account folder or login was touched along the way.
  assert.strictEqual(fs.readFileSync(path.join(dir, '.credentials.json'), 'utf8'), 'secret');

  subscriptions.forEach((s) => s && s.dispose && s.dispose());
  fs.rmSync(home, { recursive: true, force: true });
  console.log('ok: fresh install, add account, validation, switch, setting shapes, paths, sharing, usage, rename, remove');
})().catch((e) => { console.error(e); process.exit(1); });
