const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('phone-sms/providers/registry.js', 'utf8');
const heroSmsSource = fs.readFileSync('phone-sms/providers/hero-sms.js', 'utf8');
const smsBowerSource = fs.readFileSync('phone-sms/providers/smsbower.js', 'utf8');
const maDaoSource = fs.readFileSync('phone-sms/providers/madao.js', 'utf8');
const nexSmsSource = fs.readFileSync('phone-sms/providers/nexsms.js', 'utf8');

function loadRegistry(root = {}) {
  return new Function('self', `${source}; return self.PhoneSmsProviderRegistry;`)(root);
}

test('phone sms provider registry normalizes ids, order and labels consistently', () => {
  const registry = loadRegistry({
    PhoneSmsHeroSmsProvider: {
      createProvider: (deps = {}) => ({ provider: 'hero-sms', deps }),
    },
    PhoneSmsSmsBowerProvider: {
      createProvider: (deps = {}) => ({ provider: 'smsbower', deps }),
    },
    PhoneSmsFiveSimProvider: {
      createProvider: (deps = {}) => ({ provider: '5sim', deps }),
    },
    PhoneSmsNexSmsProvider: {
      createProvider: (deps = {}) => ({ provider: 'nexsms', deps }),
    },
    PhoneSmsMaDaoProvider: {
      createProvider: (deps = {}) => ({ provider: 'madao', deps }),
    },
    PhoneSmsCustomUrlProvider: {
      createProvider: (deps = {}) => ({ provider: 'custom-url', deps }),
    },
  });

  assert.deepStrictEqual(registry.getProviderIds(), ['smsbower', 'hero-sms', '5sim', 'nexsms', 'madao', 'custom-url']);
  assert.equal(registry.normalizeProviderId(' SMSBower '), 'smsbower');
  assert.equal(registry.normalizeProviderId(' NEXSMS '), 'nexsms');
  assert.equal(registry.normalizeProviderId(' MaDao '), 'madao');
  assert.equal(registry.normalizeProviderId(' Custom-URL '), 'custom-url');
  assert.equal(registry.normalizeProviderId('unknown-provider'), 'smsbower');
  assert.equal(registry.getProviderLabel('nexsms'), 'NexSMS');
  assert.equal(registry.getProviderLabel('smsbower'), 'SMSBower');
  assert.equal(registry.getProviderLabel('madao'), 'MaDao');
  assert.equal(registry.getProviderLabel('custom-url'), '自定义 URL 接码');
  assert.equal(registry.getProviderDefinition('nexsms').moduleKey, 'PhoneSmsNexSmsProvider');
  assert.equal(registry.getProviderDefinition('smsbower').moduleKey, 'PhoneSmsSmsBowerProvider');
  assert.equal(registry.getProviderDefinition('madao').moduleKey, 'PhoneSmsMaDaoProvider');
  assert.equal(registry.getProviderDefinition('custom-url').moduleKey, 'PhoneSmsCustomUrlProvider');
  assert.deepStrictEqual(
    registry.normalizeProviderOrder([
      { provider: 'madao' },
      { provider: 'nexsms' },
      { provider: 'smsbower' },
      { id: '5sim' },
      { value: 'hero-sms' },
      'MADAO',
      'NEXSMS',
    ]),
    ['madao', 'nexsms', 'smsbower', '5sim', 'hero-sms']
  );
  assert.deepStrictEqual(
    registry.normalizeProviderOrder([], ['madao', 'nexsms', 'smsbower', '5sim', 'nexsms']),
    ['madao', 'nexsms', 'smsbower', '5sim']
  );
  assert.deepStrictEqual(
    registry.createProvider('5sim', { foo: 1 }),
    { provider: '5sim', deps: { foo: 1 } }
  );
  assert.deepStrictEqual(
    registry.createProvider('madao', { foo: 2 }),
    { provider: 'madao', deps: { foo: 2 } }
  );
  assert.deepStrictEqual(
    registry.createProvider('nexsms', { foo: 3 }),
    { provider: 'nexsms', deps: { foo: 3 } }
  );
  assert.deepStrictEqual(
    registry.createProvider('smsbower', { foo: 4 }),
    { provider: 'smsbower', deps: { foo: 4 } }
  );
});

test('phone sms provider registry can create and use the real SMSBower provider module', async () => {
  const requests = [];
  const root = {};
  new Function('self', `${heroSmsSource}; return self.PhoneSmsHeroSmsProvider;`)(root);
  new Function('self', `${smsBowerSource}; return self.PhoneSmsSmsBowerProvider;`)(root);
  const registry = loadRegistry(root);

  const provider = registry.createProvider('smsbower', {
    fetchImpl: async (url) => {
      const parsedUrl = new URL(url);
      requests.push(parsedUrl);
      const action = parsedUrl.searchParams.get('action');
      if (action === 'getPrices') {
        return {
          ok: true,
          text: async () => JSON.stringify({
            52: { dr: { cost: 0.08, count: 10, physicalCount: 10 } },
          }),
        };
      }
      if (action === 'getNumber') {
        return { ok: true, text: async () => 'ACCESS_NUMBER:12345:6688888888' };
      }
      if (action === 'getStatus') {
        return { ok: true, text: async () => 'STATUS_OK:123456' };
      }
      if (action === 'setStatus') {
        return { ok: true, text: async () => 'ACCESS_READY' };
      }
      throw new Error(`Unexpected SMSBower action: ${action}`);
    },
    sleepWithStop: async () => {},
    throwIfStopped: () => {},
  });

  assert.equal(provider.id, 'smsbower');
  assert.equal(provider.label, 'SMSBower');
  assert.equal(provider.defaultServiceCode, 'dr');
  assert.equal(typeof provider.fetchBalance, 'function');
  assert.equal(typeof provider.fetchPrices, 'function');
  assert.equal(typeof provider.requestActivation, 'function');
  assert.equal(typeof provider.pollActivationCode, 'function');

  const state = {
    smsBowerApiKey: 'demo-key',
    smsBowerCountryId: 39,
    smsBowerCountryLabel: 'Argentina',
    smsBowerCountryFallback: [],
    smsBowerMinPrice: '',
    smsBowerMaxPrice: '',
  };
  const activation = await provider.requestActivation(state);
  const code = await provider.pollActivationCode(state, activation, { timeoutMs: 1000, intervalMs: 1, maxRounds: 1 });
  await provider.finishActivation(state, activation);
  await provider.cancelActivation(state, activation);
  await provider.requestAdditionalSms(state, activation);

  assert.equal(activation.provider, 'smsbower');
  assert.equal(activation.activationId, '12345');
  assert.equal(activation.phoneNumber, '6688888888');
  assert.equal(code, '123456');
  const getNumberRequest = requests.find((url) => url.searchParams.get('action') === 'getNumber');
  assert.equal(getNumberRequest.host, 'smsbower.page');
  assert.equal(getNumberRequest.searchParams.get('service'), 'dr');
  assert.equal(getNumberRequest.searchParams.get('country'), '39');
  assert.equal(getNumberRequest.searchParams.get('api_key'), 'demo-key');
  assert.deepStrictEqual(
    requests
      .filter((url) => url.searchParams.get('action') === 'setStatus')
      .map((url) => url.searchParams.get('status')),
    ['6', '8', '3']
  );
});

test('phone sms provider registry can create the real MaDao provider module', () => {
  const maDaoModule = new Function('self', `${maDaoSource}; return self.PhoneSmsMaDaoProvider;`)({});
  const registry = loadRegistry({
    PhoneSmsMaDaoProvider: maDaoModule,
  });

  const provider = registry.createProvider('madao', { fetchImpl: 'demo-fetch' });

  assert.equal(provider.id, 'madao');
  assert.equal(provider.label, 'MaDao');
  assert.equal(provider.defaultProduct, 'openai');
  assert.equal(typeof provider.acquireActivation, 'function');
  assert.equal(typeof provider.pollActivation, 'function');
  assert.equal(typeof provider.releaseActivation, 'function');
  assert.equal(provider.mapTicketStatus('waiting_code'), 'waiting_code');
});

test('phone sms provider registry can create the real NexSMS provider module', () => {
  const nexSmsModule = new Function('self', `${nexSmsSource}; return self.PhoneSmsNexSmsProvider;`)({});
  const registry = loadRegistry({
    PhoneSmsNexSmsProvider: nexSmsModule,
  });

  const provider = registry.createProvider('nexsms', { fetchImpl: 'demo-fetch' });

  assert.equal(provider.id, 'nexsms');
  assert.equal(provider.label, 'NexSMS');
  assert.equal(provider.defaultProduct, 'OpenAI');
  assert.equal(provider.defaultServiceCode, 'ot');
  assert.equal(typeof provider.fetchBalance, 'function');
  assert.equal(typeof provider.fetchPrices, 'function');
  assert.equal(provider.normalizeCountryId('8'), 8);
  assert.equal(provider.normalizeServiceCode(' OT '), 'ot');
});
