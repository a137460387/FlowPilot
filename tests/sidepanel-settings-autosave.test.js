const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('sidepanel/sidepanel.js', 'utf8');
const htmlSource = fs.readFileSync('sidepanel/sidepanel.html', 'utf8');
const backgroundSource = fs.readFileSync('background.js', 'utf8');
const settingsSchemaSource = fs.readFileSync('core/flow-kernel/settings-schema.js', 'utf8');
const DEFAULT_CPA_MANAGEMENT_URL = '';

function extractFunction(name) {
  const markers = [`async function ${name}(`, `function ${name}(`];
  const start = markers
    .map((marker) => source.indexOf(marker))
    .find((index) => index >= 0);
  assert.notEqual(start, -1, `missing ${name}`);

  let parenDepth = 0;
  let signatureEnded = false;
  let braceStart = -1;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') parenDepth += 1;
    if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) signatureEnded = true;
    }
    if (ch === '{' && signatureEnded) {
      braceStart = i;
      break;
    }
  }

  let depth = 0;
  for (let i = braceStart; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  throw new Error(`unterminated ${name}`);
}

test('focused settings editor still autosaves without repainting the focused field', async () => {
  const bundle = [
    extractFunction('isEditableElementInSettingsCard'),
    extractFunction('scheduleSettingsAutoSave'),
    extractFunction('saveSettings'),
  ].join('\n');

  const api = new Function(`
class MockElement {
  constructor(tagName, type = '') {
    this.tagName = tagName;
    this.type = type;
    this.isContentEditable = false;
  }
}
const Element = MockElement;
const focusedInput = new MockElement('input', 'text');
const settingsCard = { contains: (element) => element === focusedInput };
const document = { activeElement: focusedInput };
let settingsAutoSaveTimer = null;
let scheduled = null;
let clearedTimer = null;
let settingsDirty = true;
let settingsSaveInFlight = false;
let settingsSaveRevision = 1;
const messages = [];
const syncedStates = [];
const dirtyMarks = [];
let applyCalls = 0;
function setTimeout(fn, delay) {
  scheduled = { fn, delay };
  return 71;
}
function clearTimeout(value) {
  clearedTimer = value;
}
function collectSettingsPayload() {
  return { vpsUrl: 'typed-value' };
}
function syncLatestState(state) {
  syncedStates.push(state);
}
function markSettingsDirty(value = true) {
  settingsDirty = value;
  if (value) settingsSaveRevision += 1;
  dirtyMarks.push(value);
}
function applySettingsState() {
  applyCalls += 1;
}
function updateSettingsSaveState() {}
function updatePanelModeUI() {}
function updateMailProviderUI() {}
function updateButtonStates() {}
const chrome = {
  runtime: {
    async sendMessage(message) {
      messages.push(message);
      return { state: { vpsUrl: message.payload.vpsUrl } };
    },
  },
};
${bundle}
return {
  scheduleSettingsAutoSave,
  async fireScheduled() {
    await scheduled.fn();
  },
  getSnapshot() {
    return {
      applyCalls,
      clearedTimer,
      dirtyMarks,
      messages,
      scheduledDelay: scheduled?.delay,
      syncedStates,
    };
  },
};
`)();

  api.scheduleSettingsAutoSave();
  let snapshot = api.getSnapshot();
  assert.equal(snapshot.scheduledDelay, 1200);
  assert.equal(snapshot.messages.length, 0);

  await api.fireScheduled();
  snapshot = api.getSnapshot();

  assert.equal(snapshot.clearedTimer, 71);
  assert.equal(snapshot.applyCalls, 0);
  assert.deepEqual(snapshot.messages, [
    {
      type: 'SAVE_SETTING',
      source: 'sidepanel',
      payload: { vpsUrl: 'typed-value' },
    },
  ]);
  assert.deepEqual(snapshot.syncedStates, [{ vpsUrl: 'typed-value' }]);
  assert.deepEqual(snapshot.dirtyMarks, [false]);
});

test('CPA url field stays empty when no management url is configured', () => {
  assert.match(
    source,
    new RegExp(`const\\s+DEFAULT_CPA_MANAGEMENT_URL\\s*=\\s*'${DEFAULT_CPA_MANAGEMENT_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`)
  );
  assert.match(source, /inputVpsUrl\.value\s*=\s*state\?\.vpsUrl\s*\|\|\s*DEFAULT_CPA_MANAGEMENT_URL/);
  assert.match(htmlSource, /placeholder="请输入 CPA 后台地址"/);
});

test('mail service and email generator default to QQ mail and Cloudflare', () => {
  assert.match(backgroundSource, /mailProvider:\s*'qq'/);
  assert.match(backgroundSource, /emailGenerator:\s*'cloudflare'/);
  assert.match(settingsSchemaSource, /email:\s*\{\s*provider:\s*'qq'/);
  assert.match(htmlSource, /<option value="qq" selected>QQ 邮箱/);
  assert.match(htmlSource, /<option value="cloudflare" selected>Cloudflare<\/option>/);
  assert.match(source, /String\(state\?\.mailProvider \|\| 'qq'\)\.trim\(\)/);
  assert.match(source, /selectEmailGenerator\.value = 'cloudflare'/);
});

test('local CPA callback mode defaults to server deployment', () => {
  assert.match(backgroundSource, /const\s+DEFAULT_LOCAL_CPA_STEP9_MODE\s*=\s*'submit'/);
  assert.match(source, /const\s+DEFAULT_LOCAL_CPA_STEP9_MODE\s*=\s*'submit'/);
  assert.match(settingsSchemaSource, /localCpaStep9Mode:\s*String\(targetState\.localCpaStep9Mode \?\? 'submit'\)\.trim\(\) \|\| 'submit'/);
  assert.match(htmlSource, /class="choice-btn is-active" data-local-cpa-step9-mode="submit" aria-pressed="true">服务器部署/);
  assert.match(htmlSource, /data-local-cpa-step9-mode="bypass" aria-pressed="false">本地部署/);
});
