import { api } from '../api.js';
import { toast } from '../toast.js';
import { escapeHtml } from '../utils.js';

const SCREEN_OPTIONS = {
  home: { label: 'Home', field: 'showOnHome', idPrefix: 'ad-screen-home', defaultVal: true },
  category: { label: 'Category', field: 'showOnCategory', idPrefix: 'ad-screen-cat', defaultVal: true },
  search: { label: 'Search', field: 'showOnSearch', idPrefix: 'ad-screen-search', defaultVal: false },
  detail: { label: 'Detail', field: 'showOnPromptDetail', idPrefix: 'ad-screen-detail', defaultVal: true },
};

const PLACEMENT_DEFS = [
  {
    type: 'APP_OPEN',
    title: 'App Open',
    icon: 'smartphone',
    color: '#38bdf8',
    summary: 'Launch & resume',
    defaultTestId: 'ca-app-pub-3940256099942544/9257395921',
    hasCooldown: true,
    cooldownLabel: 'Cooldown (sec)',
    defaultCooldown: 60,
    hasSessionCap: true,
    defaultMaxPerSession: 0,
    screens: [],
  },
  {
    type: 'NATIVE',
    title: 'Native Feed',
    icon: 'layers',
    color: '#a855f7',
    summary: 'In-grid native card',
    defaultTestId: 'ca-app-pub-3940256099942544/2247696110',
    hasInterval: true,
    intervalLabel: 'Every N Prompts',
    defaultInterval: 6,
    screens: ['home', 'category', 'search'],
  },
  {
    type: 'BANNER',
    title: 'Banner',
    icon: 'layout',
    color: '#10b981',
    summary: 'Bottom bar banner',
    defaultTestId: 'ca-app-pub-3940256099942544/6300978111',
    screens: ['category', 'search', 'detail'],
  },
  {
    type: 'REWARDED',
    title: 'Rewarded',
    icon: 'play-square',
    color: '#ec4899',
    summary: 'Unlock premium prompt',
    defaultTestId: 'ca-app-pub-3940256099942544/5224354917',
    hasSessionCap: true,
    defaultMaxPerSession: 0,
    screens: [],
  },
  {
    type: 'INTERSTITIAL',
    title: 'Interstitial',
    icon: 'maximize-2',
    color: '#f59e0b',
    summary: 'Full-screen on click',
    defaultTestId: 'ca-app-pub-3940256099942544/1033173712',
    hasInterval: true,
    intervalLabel: 'Every N Clicks',
    defaultInterval: 3,
    hasStartAfter: true,
    startAfterLabel: 'Start After Clicks',
    defaultStartAfter: 0,
    hasCooldown: true,
    cooldownLabel: 'Cooldown (sec)',
    defaultCooldown: 30,
    hasSessionCap: true,
    defaultMaxPerSession: 0,
    screens: ['home', 'category', 'search'],
  },
];

const TEST_UNIT_PREFIX = 'ca-app-pub-3940256099942544/';
const PROFILES_KEY = 'ad_unit_profiles_v1';

let unitProfiles = {};
let hasRemoteProfilesKey = false;

function readLocalProfiles() {
  try {
    return JSON.parse(localStorage.getItem(PROFILES_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

async function persistUnitProfiles(container) {
  const next = { ...unitProfiles };
  PLACEMENT_DEFS.forEach((def) => {
    const liveInput = container.querySelector(`#ad-live-unit-${def.type}`);
    const testInput = container.querySelector(`#ad-test-unit-${def.type}`);
    const testToggle = container.querySelector(`#ad-test-mode-${def.type}`);
    if (liveInput || testInput) {
      next[def.type] = {
        liveId: liveInput ? liveInput.value.trim() : (next[def.type]?.liveId || ''),
        testId: (testInput ? testInput.value.trim() : '') || def.defaultTestId,
        useTest: testToggle ? testToggle.checked : Boolean(next[def.type]?.useTest),
      };
    }
  });
  unitProfiles = next;
  localStorage.setItem(PROFILES_KEY, JSON.stringify(unitProfiles));

  const serialized = JSON.stringify(unitProfiles);
  try {
    if (hasRemoteProfilesKey) {
      await api.updateAppSetting(PROFILES_KEY, serialized);
    } else {
      try {
        await api.createAppSetting({
          key: PROFILES_KEY,
          value: serialized,
          valueType: 'json',
          description: 'Stores per-unit Live and Test AdMob IDs without overwriting live IDs.',
        });
        hasRemoteProfilesKey = true;
      } catch {
        await api.updateAppSetting(PROFILES_KEY, serialized);
        hasRemoteProfilesKey = true;
      }
    }
  } catch (err) {
    console.warn('Could not persist ad unit profiles remotely:', err);
  }
}

export async function renderAdConfig(container) {
  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 22px;">
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="page-header-title">Ad Config (Android)</h1>
          <p style="font-size: 0.85rem; color: var(--text-secondary);">Live &amp; Test AdMob IDs, frequency caps, and screen placements</p>
        </div>
        <button class="btn btn-primary" id="btn-save-all-ads">
          <i data-lucide="check" style="width: 16px; height: 16px;"></i> Save All
        </button>
      </div>

      <!-- Placement Cards -->
      <div id="ads-cards-container" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 18px;">
        <div style="padding: 36px; text-align: center; color: var(--text-muted); grid-column: 1 / -1;">Loading ad configs...</div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  await fetchAndRenderAdPlacements(container);

  container.querySelector('#btn-save-all-ads')?.addEventListener('click', () => saveAllPlacements(container));
}

function updateCardModeUI(container, adType) {
  const isTest = container.querySelector(`#ad-test-mode-${adType}`)?.checked ?? false;
  const badge = container.querySelector(`#ad-mode-badge-${adType}`);
  const liveWrap = container.querySelector(`#ad-live-wrap-${adType}`);
  const testWrap = container.querySelector(`#ad-test-wrap-${adType}`);

  if (badge) {
    badge.textContent = isTest ? 'TEST' : 'LIVE';
    badge.className = `badge ${isTest ? 'badge-warning' : 'badge-success'}`;
  }
  if (liveWrap) liveWrap.style.opacity = isTest ? '0.6' : '1';
  if (testWrap) testWrap.style.opacity = isTest ? '1' : '0.6';
}

function collectPlacementPayload(container, def, existingConfig = {}) {
  const liveInput = container.querySelector(`#ad-live-unit-${def.type}`);
  const testInput = container.querySelector(`#ad-test-unit-${def.type}`);
  const testModeToggle = container.querySelector(`#ad-test-mode-${def.type}`);
  const enableInput = container.querySelector(`#ad-enable-${def.type}`);
  const intervalInput = container.querySelector(`#ad-interval-${def.type}`);
  const startAfterInput = container.querySelector(`#ad-start-after-${def.type}`);
  const cooldownInput = container.querySelector(`#ad-cooldown-${def.type}`);
  const sessionCapInput = container.querySelector(`#ad-max-session-${def.type}`);

  const readScreenCheck = (screenKey) => {
    const opt = SCREEN_OPTIONS[screenKey];
    const el = container.querySelector(`#${opt.idPrefix}-${def.type}`);
    if (el) return el.checked;
    return existingConfig[opt.field] !== undefined ? existingConfig[opt.field] : opt.defaultVal;
  };

  const liveId = liveInput ? liveInput.value.trim() : '';
  const testId = (testInput ? testInput.value.trim() : '') || def.defaultTestId;
  const useTest = testModeToggle ? testModeToggle.checked : false;

  return {
    adType: def.type,
    platform: 'ANDROID',
    adUnitId: useTest ? testId : liveId,
    enabled: enableInput ? enableInput.checked : true,
    frequencyType: (def.type === 'INTERSTITIAL' || def.type === 'NATIVE') ? 'EVERY_N_ACTIONS' : 'MANUAL',
    frequencyValue: intervalInput ? (parseInt(intervalInput.value, 10) || def.defaultInterval || 3) : (def.defaultInterval || 0),
    startAfterClicks: startAfterInput ? (parseInt(startAfterInput.value, 10) || 0) : 0,
    cooldownSeconds: cooldownInput ? (parseInt(cooldownInput.value, 10) || 0) : (def.defaultCooldown || 0),
    maxPerSession: sessionCapInput ? (parseInt(sessionCapInput.value, 10) || 0) : 0,
    showOnHome: readScreenCheck('home'),
    showOnCategory: readScreenCheck('category'),
    showOnSearch: readScreenCheck('search'),
    showOnPromptDetail: readScreenCheck('detail'),
  };
}

let cachedConfigs = [];

function findConfigForType(configs, adType) {
  return (
    configs.find((c) => c.adType === adType && c.platform === 'ANDROID') ||
    configs.find((c) => c.adType === adType && c.platform === 'ALL') ||
    configs.find((c) => c.adType === adType) ||
    {}
  );
}

function mergeConfigCache(savedRow) {
  if (!savedRow || !savedRow.adType) return;
  const idx = cachedConfigs.findIndex(
    (c) => c.adType === savedRow.adType && c.platform === savedRow.platform
  );
  if (idx >= 0) {
    cachedConfigs[idx] = savedRow;
  } else {
    cachedConfigs.push(savedRow);
  }
}

async function fetchAndRenderAdPlacements(container) {
  const cardsContainer = container.querySelector('#ads-cards-container');
  if (!cardsContainer) return;

  try {
    const [adsRes, configRes] = await Promise.all([
      api.getAdConfigs().catch(() => ({ data: [] })),
      api.getAppConfig().catch(() => ({ data: [] })),
    ]);

    const configs = adsRes?.data || [];
    cachedConfigs = configs;
    const settings = configRes?.data || [];

    const profilesSetting = settings.find((s) => s.key === PROFILES_KEY);
    hasRemoteProfilesKey = Boolean(profilesSetting);
    let remoteProfiles = {};
    if (profilesSetting?.value) {
      try {
        remoteProfiles = JSON.parse(profilesSetting.value) || {};
      } catch {
        remoteProfiles = {};
      }
    }
    unitProfiles = { ...readLocalProfiles(), ...remoteProfiles };

    cardsContainer.innerHTML = PLACEMENT_DEFS.map((def) => {
      const existing = findConfigForType(configs, def.type);
      const storedProfile = unitProfiles[def.type] || {};
      const activeId = (existing.adUnitId || '').trim();
      const testId = storedProfile.testId || def.defaultTestId;
      const isTestActive = activeId
        ? (activeId.startsWith(TEST_UNIT_PREFIX) || activeId === testId)
        : Boolean(storedProfile.useTest);
      const liveId = !isTestActive && activeId ? activeId : (storedProfile.liveId || '');

      const enabled = existing.enabled !== undefined ? existing.enabled : true;
      const interval = existing.frequencyValue > 0 ? existing.frequencyValue : (def.defaultInterval || 3);
      const startAfterClicks = existing.startAfterClicks ?? def.defaultStartAfter ?? 0;
      const cooldownSeconds = existing.cooldownSeconds ?? def.defaultCooldown ?? 0;
      const maxPerSession = existing.maxPerSession ?? def.defaultMaxPerSession ?? 0;

      return `
        <div class="card ad-placement-card" data-type="${def.type}" style="display: flex; flex-direction: column; justify-content: space-between; gap: 14px; padding: 18px; border: 1px solid var(--border-subtle); background: rgba(15, 23, 42, 0.65);">
          <div style="display: flex; flex-direction: column; gap: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px;">
              <div style="display: flex; align-items: center; gap: 10px;">
                <span style="display: inline-flex; padding: 8px; border-radius: 10px; background: ${def.color}18; color: ${def.color};">
                  <i data-lucide="${def.icon}" style="width: 19px; height: 19px;"></i>
                </span>
                <div>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="font-size: 0.98rem; font-weight: 700; color: #fff;">${def.title}</span>
                    <span id="ad-mode-badge-${def.type}" class="badge ${isTestActive ? 'badge-warning' : 'badge-success'}" style="font-size: 0.66rem; padding: 1px 6px;">${isTestActive ? 'TEST' : 'LIVE'}</span>
                  </div>
                  <div style="font-size: 0.74rem; color: var(--text-muted);">${def.summary}</div>
                </div>
              </div>
              <label class="switch switch-sm" title="Enable/Disable placement">
                <input type="checkbox" class="ad-enable-toggle" data-ad-type="${def.type}" id="ad-enable-${def.type}" ${enabled ? 'checked' : ''} />
                <span class="slider"></span>
              </label>
            </div>

            <!-- Per-unit Test Mode Toggle -->
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; border-radius: var(--radius-sm); background: rgba(255,255,255,0.03); border: 1px solid var(--border-subtle);">
              <span style="font-size: 0.78rem; font-weight: 600; color: var(--text-secondary);">Use Test ID</span>
              <label class="switch switch-sm">
                <input type="checkbox" class="ad-test-mode-toggle" data-ad-type="${def.type}" id="ad-test-mode-${def.type}" ${isTestActive ? 'checked' : ''} />
                <span class="slider"></span>
              </label>
            </div>

            <!-- Separate Live & Test Unit IDs -->
            <div id="ad-live-wrap-${def.type}" style="opacity: ${isTestActive ? '0.6' : '1'}; transition: opacity 0.15s ease;">
              <label class="form-label" for="ad-live-unit-${def.type}" style="font-size: 0.75rem; margin-bottom: 4px; color: #34d399;">Live Unit ID</label>
              <input type="text" id="ad-live-unit-${def.type}" class="input-text" style="font-family: monospace; font-size: 0.79rem;" value="${escapeHtml(liveId)}" placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/xxxxxxxxxx" />
            </div>

            <div id="ad-test-wrap-${def.type}" style="opacity: ${isTestActive ? '1' : '0.6'}; transition: opacity 0.15s ease;">
              <label class="form-label" for="ad-test-unit-${def.type}" style="font-size: 0.75rem; margin-bottom: 4px; color: #fbbf24;">Test Unit ID</label>
              <input type="text" id="ad-test-unit-${def.type}" class="input-text" style="font-family: monospace; font-size: 0.79rem;" value="${escapeHtml(testId)}" placeholder="${def.defaultTestId}" />
            </div>

            ${(def.hasInterval || def.hasStartAfter || def.hasCooldown || def.hasSessionCap) ? `
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px;">
                ${def.hasInterval ? `
                  <div>
                    <label class="form-label" style="font-size: 0.74rem; margin-bottom: 4px;">${def.intervalLabel}</label>
                    <input type="number" id="ad-interval-${def.type}" class="input-text" min="1" max="100" value="${interval}" />
                  </div>
                ` : ''}
                ${def.hasStartAfter ? `
                  <div>
                    <label class="form-label" style="font-size: 0.74rem; margin-bottom: 4px;">${def.startAfterLabel}</label>
                    <input type="number" id="ad-start-after-${def.type}" class="input-text" min="0" max="1000" value="${startAfterClicks}" />
                  </div>
                ` : ''}
                ${def.hasCooldown ? `
                  <div>
                    <label class="form-label" style="font-size: 0.74rem; margin-bottom: 4px;">${def.cooldownLabel}</label>
                    <input type="number" id="ad-cooldown-${def.type}" class="input-text" min="0" max="3600" value="${cooldownSeconds}" />
                  </div>
                ` : ''}
                ${def.hasSessionCap ? `
                  <div>
                    <label class="form-label" style="font-size: 0.74rem; margin-bottom: 4px;">Max / Session (0=∞)</label>
                    <input type="number" id="ad-max-session-${def.type}" class="input-text" min="0" max="100" value="${maxPerSession}" />
                  </div>
                ` : ''}
              </div>
            ` : ''}

            ${def.screens.length ? `
              <div>
                <div style="font-size: 0.72rem; font-weight: 600; color: var(--text-muted); margin-bottom: 6px;">Screens</div>
                <div style="display: flex; flex-wrap: wrap; gap: 10px; font-size: 0.78rem; color: var(--text-secondary);">
                  ${def.screens.map((key) => {
                    const opt = SCREEN_OPTIONS[key];
                    const checked = existing[opt.field] !== undefined ? existing[opt.field] : opt.defaultVal;
                    return `<label style="display: inline-flex; align-items: center; gap: 5px; cursor: pointer;"><input type="checkbox" id="${opt.idPrefix}-${def.type}" ${checked ? 'checked' : ''} style="accent-color: #6366f1;" /> ${opt.label}</label>`;
                  }).join('')}
                </div>
              </div>
            ` : ''}
          </div>

          <div style="display: flex; justify-content: flex-end; padding-top: 10px; border-top: 1px solid var(--border-subtle);">
            <button class="btn btn-secondary btn-sm save-single-ad-btn" data-type="${def.type}">
              <i data-lucide="check" style="width: 14px; height: 14px;"></i> Save
            </button>
          </div>
        </div>
      `;
    }).join('');

    if (window.lucide) window.lucide.createIcons();

    cardsContainer.querySelectorAll('.ad-enable-toggle').forEach((toggle) => {
      toggle.addEventListener('change', async () => {
        const adType = toggle.getAttribute('data-ad-type');
        const ok = await savePlacementCard(container, adType, null);
        if (!ok) {
          toggle.checked = !toggle.checked;
        }
      });
    });

    cardsContainer.querySelectorAll('.ad-test-mode-toggle').forEach((toggle) => {
      toggle.addEventListener('change', () => {
        updateCardModeUI(container, toggle.getAttribute('data-ad-type'));
      });
    });

    cardsContainer.querySelectorAll('.save-single-ad-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await savePlacementCard(container, btn.getAttribute('data-type'), btn);
      });
    });
  } catch (err) {
    cardsContainer.innerHTML = `<div style="padding: 30px; text-align: center; color: #fb7185; grid-column: 1 / -1;">Failed to load ad configs.</div>`;
  }
}

async function syncMasterFlagFromCards(container) {
  const anyEnabled = PLACEMENT_DEFS.some(
    (def) => container.querySelector(`#ad-enable-${def.type}`)?.checked
  );
  await api.updateAppSetting('ads_enabled', anyEnabled ? 'true' : 'false').catch(() => {});
}

async function savePlacementCard(container, adType, buttonEl) {
  const def = PLACEMENT_DEFS.find((d) => d.type === adType);
  if (!def) return false;

  const existing = findConfigForType(cachedConfigs, adType);
  const payload = collectPlacementPayload(container, def, existing);
  if (payload.enabled && !payload.adUnitId) {
    toast.error(`Enter a Live Unit ID for ${def.title} or turn on Use Test ID`);
    return false;
  }

  if (buttonEl) buttonEl.disabled = true;

  try {
    await persistUnitProfiles(container);
    const res = await api.upsertAdConfig(payload);
    if (res?.data) mergeConfigCache(res.data);
    await syncMasterFlagFromCards(container);
    toast.success(`${def.title} ${payload.enabled ? 'enabled' : 'disabled'} (${payload.adUnitId.startsWith(TEST_UNIT_PREFIX) ? 'Test' : 'Live'})`);
    return true;
  } catch (err) {
    toast.error(err.message || `Failed to save ${adType}`);
    return false;
  } finally {
    if (buttonEl) buttonEl.disabled = false;
  }
}

async function saveAllPlacements(container) {
  const saveAllBtn = container.querySelector('#btn-save-all-ads');
  if (saveAllBtn) saveAllBtn.disabled = true;

  try {
    const payloads = PLACEMENT_DEFS.map((def) => {
      const existing = findConfigForType(cachedConfigs, def.type);
      return collectPlacementPayload(container, def, existing);
    });
    const missing = payloads.find((p) => p.enabled && !p.adUnitId);
    if (missing) {
      toast.error(`Enter a Live Unit ID for ${missing.adType} or turn on Use Test ID`);
      return;
    }

    await persistUnitProfiles(container);
    const results = await Promise.all(payloads.map((p) => api.upsertAdConfig(p)));
    results.forEach((r) => {
      if (r?.data) mergeConfigCache(r.data);
    });
    await syncMasterFlagFromCards(container);
    toast.success('All ad placements saved');
  } catch (err) {
    toast.error(err.message || 'Failed to save ad configs');
  } finally {
    if (saveAllBtn) saveAllBtn.disabled = false;
  }
}
