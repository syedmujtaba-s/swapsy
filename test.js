// Self-check: node test.js. Runs the real extension against a fake vscode module.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'switcher-home-'));
process.env.USERPROFILE = process.env.HOME = home;

const settings = { 'claudeCode.environmentVariables': [{ name: 'OTHER', value: 'x' }] };
const ui = { pick: null, input: null, validate: null, info: [] };
let command;

const vscode = {
  StatusBarAlignment: { Right: 2 },
  ConfigurationTarget: { Global: 1 },
  QuickPickItemKind: { Separator: -1 },
  InputBoxValidationSeverity: { Info: 1 },
  ThemeColor: class {},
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
    createStatusBarItem: () => ({ show() {}, hide() {} }),
    showQuickPick: async (items) => ui.pick(items),
    showInputBox: async (opts) => { ui.validate = opts.validateInput; return ui.input; },
    showInformationMessage: async (msg) => { ui.info.push(msg); return 'Later'; },
    showWarningMessage: async (msg) => { throw new Error(msg); },
  },
  commands: { registerCommand: (_id, fn) => (command = fn) },
};

const load = Module._load;
Module._load = (req, ...rest) => (req === 'vscode' ? vscode : load(req, ...rest));
require('./extension').activate({ subscriptions: [] });

(async () => {
  // Fresh install: only Default (~/.claude) plus the add button.
  let shown;
  ui.pick = (items) => { shown = items; return items.find((i) => i.add); };
  ui.input = '  My Work ';
  await command();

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
  assert.match(ui.info.pop(), /set to My Work\..*sign in from the Claude panel/);

  // The new account is now active, and "my-work" would reuse its folder.
  ui.pick = (items) => { shown = items; };
  await command();
  assert.match(shown.find((i) => i.account === 'My Work').label, /check/);
  ui.pick = (items) => items.find((i) => i.add);
  ui.input = undefined;
  await command();
  assert.strictEqual(ui.validate('my-work'), 'Already used by "My Work".');

  // Switching back to Default removes CLAUDE_CONFIG_DIR and keeps the other env vars.
  ui.pick = (items) => items.find((i) => i.account === 'Default');
  await command();
  assert.deepStrictEqual(settings['claudeCode.environmentVariables'], [{ name: 'OTHER', value: 'x' }]);

  fs.rmSync(home, { recursive: true, force: true });
  console.log('ok: fresh install, add account, validation, switch');
})().catch((e) => { console.error(e); process.exit(1); });
