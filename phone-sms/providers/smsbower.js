// phone-sms/providers/smsbower.js - SMSBower adapter using handler_api.php semantics
(function attachSmsBowerProvider(root, factory) {
  root.PhoneSmsSmsBowerProvider = factory(root);
})(typeof self !== 'undefined' ? self : globalThis, function createSmsBowerProviderModule(root) {
  const PROVIDER_ID = 'smsbower';
  const DELEGATE_PROVIDER_ID = 'hero-sms';
  const DEFAULT_BASE_URL = 'https://smsbower.page/stubs/handler_api.php';
  const DEFAULT_SERVICE_CODE = 'dr';
  const DEFAULT_SERVICE_LABEL = 'OpenAI';
  const DEFAULT_COUNTRY_ID = 39;
  const DEFAULT_COUNTRY_LABEL = 'Argentina';
  const DEFAULT_OPERATOR = 'any';

  function getHeroSmsModule() {
    return root?.PhoneSmsHeroSmsProvider || null;
  }

  function normalizeSmsBowerCountryId(value, fallback = DEFAULT_COUNTRY_ID) {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.normalizeHeroSmsCountryId === 'function') {
      return heroModule.normalizeHeroSmsCountryId(value, fallback);
    }
    const parsed = Math.floor(Number(value));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    const fallbackParsed = Math.floor(Number(fallback));
    return Number.isFinite(fallbackParsed) && fallbackParsed > 0 ? fallbackParsed : DEFAULT_COUNTRY_ID;
  }

  function normalizeOptionalSmsBowerCountryId(value) {
    const parsed = Math.floor(Number(value));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  function normalizeSmsBowerCountryLabel(value = '', fallback = DEFAULT_COUNTRY_LABEL) {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.normalizeHeroSmsCountryLabel === 'function') {
      return heroModule.normalizeHeroSmsCountryLabel(value, fallback);
    }
    return String(value || '').trim() || fallback;
  }

  function normalizeSmsBowerMaxPrice(value = '') {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.normalizeHeroSmsMaxPrice === 'function') {
      return heroModule.normalizeHeroSmsMaxPrice(value);
    }
    const rawValue = String(value ?? '').trim();
    if (!rawValue) return '';
    const numeric = Number(rawValue);
    if (!Number.isFinite(numeric) || numeric <= 0) return '';
    return String(Math.round(numeric * 10000) / 10000);
  }

  function normalizeSmsBowerCountryFallback(value = []) {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.normalizeHeroSmsCountryFallback === 'function') {
      return heroModule.normalizeHeroSmsCountryFallback(value);
    }
    const source = Array.isArray(value)
      ? value
      : String(value || '')
        .split(/[\r\n,，;；]+/)
        .map((entry) => String(entry || '').trim())
        .filter(Boolean);
    const seen = new Set();
    const normalized = [];
    for (const entry of source) {
      let id = 0;
      let label = '';
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        id = normalizeOptionalSmsBowerCountryId(entry.id ?? entry.countryId);
        label = String((entry.label ?? entry.countryLabel) || '').trim();
      } else {
        const text = String(entry || '').trim();
        const structured = text.match(/^(\d+)\s*(?:[:|/-]\s*(.+))?$/);
        id = normalizeOptionalSmsBowerCountryId(structured?.[1] || text);
        label = String(structured?.[2] || '').trim();
      }
      if (!id || seen.has(id)) continue;
      seen.add(id);
      normalized.push({ id, label: label || `Country #${id}` });
    }
    return normalized;
  }

  function normalizeCountryKey(value) {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.normalizeCountryKey === 'function') {
      return heroModule.normalizeCountryKey(value);
    }
    const countryId = normalizeSmsBowerCountryId(value, 0);
    return countryId > 0 ? String(countryId) : '';
  }

  function normalizeBaseUrl(value = '') {
    const trimmed = String(value || '').trim() || DEFAULT_BASE_URL;
    try {
      return new URL(trimmed).toString();
    } catch {
      return DEFAULT_BASE_URL;
    }
  }

  function relabelText(value = '') {
    return String(value || '')
      .replace(/HeroSMS/g, 'SMSBower')
      .replace(/hero-sms/gi, PROVIDER_ID);
  }

  function relabelPayload(value) {
    if (typeof value === 'string') {
      return relabelText(value);
    }
    if (Array.isArray(value)) {
      return value.map((entry) => relabelPayload(entry));
    }
    if (!value || typeof value !== 'object') {
      return value;
    }
    const next = { ...value };
    ['message', 'msg', 'error', 'title', 'status'].forEach((key) => {
      if (typeof next[key] === 'string') {
        next[key] = relabelText(next[key]);
      }
    });
    return next;
  }

  function relabelError(error) {
    if (error instanceof Error) {
      try {
        error.message = relabelText(error.message);
      } catch (_) {
        return new Error(relabelText(error.message || error));
      }
      if (error.payload !== undefined) {
        error.payload = relabelPayload(error.payload);
      }
      return error;
    }
    return new Error(relabelText(error));
  }

  function mapStateToHeroSmsState(state = {}) {
    const smsBowerCountryFallback = normalizeSmsBowerCountryFallback(state?.smsBowerCountryFallback);
    const smsBowerPrimaryCountry = normalizeOptionalSmsBowerCountryId(state?.smsBowerCountryId);
    const primaryCountry = smsBowerPrimaryCountry || normalizeSmsBowerCountryId(DEFAULT_COUNTRY_ID);
    return {
      ...(state || {}),
      phoneSmsProvider: DELEGATE_PROVIDER_ID,
      heroSmsApiKey: String(state?.smsBowerApiKey || '').trim(),
      heroSmsBaseUrl: normalizeBaseUrl(state?.smsBowerBaseUrl),
      heroSmsOperator: DEFAULT_OPERATOR,
      heroSmsCountryId: primaryCountry,
      heroSmsCountryLabel: normalizeSmsBowerCountryLabel(
        state?.smsBowerCountryLabel,
        primaryCountry === DEFAULT_COUNTRY_ID ? DEFAULT_COUNTRY_LABEL : `Country #${primaryCountry}`
      ),
      heroSmsCountryFallback: smsBowerCountryFallback,
      heroSmsMinPrice: normalizeSmsBowerMaxPrice(state?.smsBowerMinPrice),
      heroSmsMaxPrice: normalizeSmsBowerMaxPrice(state?.smsBowerMaxPrice),
      heroSmsPreferredPrice: normalizeSmsBowerMaxPrice(state?.smsBowerPreferredPrice),
      heroSmsAcquirePriority: state?.smsBowerAcquirePriority || state?.heroSmsAcquirePriority,
      heroSmsActivationRetryRounds: state?.smsBowerActivationRetryRounds || state?.heroSmsActivationRetryRounds,
      heroSmsActivationRetryDelayMs: state?.smsBowerActivationRetryDelayMs || state?.heroSmsActivationRetryDelayMs,
    };
  }

  function mapActivationToSmsBower(activation) {
    if (!activation || typeof activation !== 'object' || Array.isArray(activation)) {
      return activation;
    }
    return {
      ...activation,
      provider: PROVIDER_ID,
      source: typeof activation.source === 'string'
        ? activation.source.replace(/hero-sms/gi, PROVIDER_ID)
        : activation.source,
    };
  }

  function mapResultToSmsBower(result) {
    if (Array.isArray(result)) {
      return result.map((entry) => mapResultToSmsBower(entry));
    }
    if (!result || typeof result !== 'object') {
      return result;
    }
    const mapped = { ...result };
    if (mapped.activation) {
      mapped.activation = mapActivationToSmsBower(mapped.activation);
    }
    if (mapped.nextActivation) {
      mapped.nextActivation = mapActivationToSmsBower(mapped.nextActivation);
    }
    if (mapped.currentActivation) {
      mapped.currentActivation = mapActivationToSmsBower(mapped.currentActivation);
    }
    if (mapped.activationId && mapped.phoneNumber) {
      return mapActivationToSmsBower(mapped);
    }
    if (typeof mapped.message === 'string') {
      mapped.message = relabelText(mapped.message);
    }
    return mapped;
  }

  function normalizeActivation(record, fallback = {}) {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.normalizeActivation !== 'function') {
      return mapActivationToSmsBower(record);
    }
    const mappedFallback = fallback && typeof fallback === 'object'
      ? { ...fallback, provider: DELEGATE_PROVIDER_ID }
      : fallback;
    return mapActivationToSmsBower(heroModule.normalizeActivation(record, mappedFallback));
  }

  function resolveActivationCountry(activation = {}, state = {}) {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.resolveActivationCountry === 'function') {
      return heroModule.resolveActivationCountry(activation, mapStateToHeroSmsState(state));
    }
    return {
      id: normalizeSmsBowerCountryId(activation?.countryId ?? state?.smsBowerCountryId),
      label: normalizeSmsBowerCountryLabel(activation?.countryLabel ?? state?.smsBowerCountryLabel),
    };
  }

  function describePayload(raw) {
    const heroModule = getHeroSmsModule();
    if (typeof heroModule?.describePayload === 'function') {
      return relabelText(heroModule.describePayload(raw));
    }
    if (typeof raw === 'string') return raw.trim();
    if (raw && typeof raw === 'object') {
      const direct = String(raw.message || raw.msg || raw.error || raw.title || raw.status || '').trim();
      if (direct) return relabelText(direct);
      try { return JSON.stringify(raw); } catch { return String(raw); }
    }
    return String(raw || '').trim();
  }

  function createProvider(deps = {}) {
    const heroModule = getHeroSmsModule();
    if (!heroModule || typeof heroModule.createProvider !== 'function') {
      throw new Error('SMSBower 依赖的 handler_api.php 兼容适配器未加载。');
    }
    const providerDeps = {
      ...deps,
      addLog: typeof deps.addLog === 'function'
        ? (message, level, ...rest) => deps.addLog(relabelText(message), level, ...rest)
        : deps.addLog,
    };
    const delegate = heroModule.createProvider(providerDeps);
    const callDelegate = async (methodName, state = {}, ...args) => {
      try {
        return await delegate[methodName](mapStateToHeroSmsState(state), ...args);
      } catch (error) {
        throw relabelError(error);
      }
    };
    const callDelegateSync = (methodName, state = {}, ...args) => {
      try {
        return delegate[methodName](mapStateToHeroSmsState(state), ...args);
      } catch (error) {
        throw relabelError(error);
      }
    };
    const capabilities = Object.freeze({
      ...(delegate.capabilities || {}),
      supportsReusableActivation: true,
      supportsAutomaticFreeReuse: true,
      supportsFreeReusePreservation: true,
      supportsPageResend: true,
      supportsPageResendProbe: true,
      requiresCountrySelection: true,
    });
    return {
      id: PROVIDER_ID,
      label: 'SMSBower',
      capabilities,
      defaultCountryId: DEFAULT_COUNTRY_ID,
      defaultCountryLabel: DEFAULT_COUNTRY_LABEL,
      defaultProduct: DEFAULT_SERVICE_LABEL,
      defaultServiceCode: DEFAULT_SERVICE_CODE,
      normalizeCountryId: normalizeSmsBowerCountryId,
      normalizeCountryLabel: normalizeSmsBowerCountryLabel,
      normalizeCountryFallback: normalizeSmsBowerCountryFallback,
      normalizeCountryKey,
      normalizeMaxPrice: normalizeSmsBowerMaxPrice,
      normalizeActivation,
      resolveCountryCandidates: (state) => callDelegateSync('resolveCountryCandidates', state),
      resolveCountryLabel: (state, countryId) => callDelegateSync('resolveCountryLabel', state, countryId),
      resolveActivationCountry,
      getActivationCountryKey: (activation) => delegate.getActivationCountryKey?.(activation) || normalizeCountryKey(activation?.countryId ?? activation?.country),
      getActivationPrice: (activation) => delegate.getActivationPrice?.(activation) ?? null,
      requestActivation: async (state, options) => mapActivationToSmsBower(await callDelegate('requestActivation', state, options)),
      reuseActivation: async (state, activation) => mapActivationToSmsBower(await callDelegate('reuseActivation', state, activation)),
      finishActivation: (state, activation) => callDelegate('finishActivation', state, activation),
      cancelActivation: (state, activation) => callDelegate('cancelActivation', state, activation),
      banActivation: (state, activation) => callDelegate('banActivation', state, activation),
      requestAdditionalSms: (state, activation) => callDelegate('requestAdditionalSms', state, activation),
      rotateActivation: async (state, activation, options) => mapResultToSmsBower(await callDelegate('rotateActivation', state, activation, options)),
      pollActivationCode: (state, activation, options) => callDelegate('pollActivationCode', state, activation, options),
      prepareActivationForReuse: async (state, activation, options) => mapResultToSmsBower(await callDelegate('prepareActivationForReuse', state, activation, options)),
      canPersistReusableActivation: () => true,
      canPreserveActivationForFreeReuse: (_state, activation) => Boolean(
        normalizeActivation(activation)
        && activation
        && typeof activation === 'object'
        && activation.phoneCodeReceived
      ),
      shouldUsePageResend: () => true,
      shouldProbePageResend: () => true,
      fetchBalance: (state) => callDelegate('fetchBalance', state),
      fetchPrices: (state, countryConfig) => callDelegate('fetchPrices', state, countryConfig),
      resolvePricePlan: (state, countryConfig) => callDelegate('resolvePricePlan', state, countryConfig),
      resolvePriceRange: (state) => callDelegateSync('resolvePriceRange', state),
      formatPriceRangeText: (...args) => delegate.formatPriceRangeText?.(...args),
      describePayload,
    };
  }

  return {
    PROVIDER_ID,
    DEFAULT_BASE_URL,
    DEFAULT_COUNTRY_ID,
    DEFAULT_COUNTRY_LABEL,
    DEFAULT_SERVICE_CODE,
    DEFAULT_SERVICE_LABEL,
    createProvider,
    describePayload,
    mapStateToHeroSmsState,
    normalizeSmsBowerCountryFallback,
    normalizeSmsBowerCountryId,
    normalizeSmsBowerCountryLabel,
    normalizeSmsBowerMaxPrice,
    normalizeCountryKey,
    normalizeActivation,
    resolveActivationCountry,
  };
});
