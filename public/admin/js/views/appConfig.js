import { api } from '../api.js';
import { toast } from '../toast.js';
import { escapeHtml } from '../utils.js';

export async function renderAppConfig(container) {
  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 22px;">
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="page-header-title">Settings</h1>
          <p style="font-size: 0.85rem; color: var(--text-secondary);">Flags, feed shuffle, and Android version control</p>
        </div>

        <div class="pill-tabs" id="config-tabs">
          <button type="button" class="pill-tab active" data-tab="flags">
            <i data-lucide="toggle-left" style="width: 14px; height: 14px;"></i> Flags
          </button>
          <button type="button" class="pill-tab" data-tab="shuffle">
            <i data-lucide="shuffle" style="width: 14px; height: 14px;"></i> Feed Shuffle
          </button>
          <button type="button" class="pill-tab" data-tab="version">
            <i data-lucide="smartphone" style="width: 14px; height: 14px;"></i> Android Version
          </button>
          <button type="button" class="pill-tab" data-tab="params">
            <i data-lucide="sliders" style="width: 14px; height: 14px;"></i> Parameters
          </button>
        </div>
      </div>

      <!-- TAB 1: Feature Flags -->
      <div class="config-panel card" data-panel="flags">
        <div class="card-header">
          <div class="card-title"><i data-lucide="toggle-left" style="color: #6366f1;"></i> Feature Flags</div>
        </div>
        <div class="card-body" id="feature-flags-container" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px;">
          <div style="padding: 18px; color: var(--text-muted);">Loading flags...</div>
        </div>
      </div>

      <!-- TAB 2: Feed Shuffle -->
      <div class="config-panel card" data-panel="shuffle" style="display: none;">
        <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <div class="card-title"><i data-lucide="shuffle" style="color: #818cf8;"></i> Synchronized Feed Shuffle</div>
          <button class="btn btn-secondary btn-sm" id="btn-force-reshuffle">
            <i data-lucide="refresh-cw" style="width: 14px; height: 14px;"></i> Reshuffle Now
          </button>
        </div>
        <div class="card-body" style="display: flex; flex-direction: column; gap: 14px;">
          <div class="toggle-switch" style="align-items: center; padding: 14px 18px;">
            <div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-weight: 700; color: #fff; font-size: 0.92rem;">Feed Shuffling</span>
                <span id="shuffle-status-badge" class="badge badge-success">ACTIVE</span>
              </div>
              <div style="font-size: 0.78rem; color: var(--text-secondary); margin-top: 2px;">Deterministic order shared across devices</div>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
              <label class="switch">
                <input type="checkbox" id="shuffle-master-toggle" checked />
                <span class="slider"></span>
              </label>
              <span id="shuffle-master-toggle-label" style="font-size: 0.85rem; font-weight: 600; min-width: 28px;">ON</span>
            </div>
          </div>

          <div style="display: flex; gap: 16px; align-items: center; justify-content: space-between; flex-wrap: wrap; background: rgba(0,0,0,0.22); padding: 14px 18px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle);">
            <div>
              <div style="font-weight: 700; color: #fff; font-size: 0.92rem;">Rotation Interval</div>
              <div style="font-size: 0.78rem; color: var(--text-secondary);">How often feed order rotates</div>
            </div>
            <select id="shuffle-interval-select" class="input-select" style="width: 220px;">
              <option value="HOURLY">Hourly</option>
              <option value="DAILY">Daily (Midnight UTC)</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
            </select>
          </div>
        </div>
      </div>

      <!-- TAB 3: Android App Version -->
      <div class="config-panel card" data-panel="version" style="display: none;">
        <div class="card-header" style="display: flex; justify-content: space-between; align-items: center;">
          <div class="card-title"><i data-lucide="smartphone" style="color: #34d399;"></i> Android App Version & Update Gate</div>
          <span class="badge badge-success">ANDROID</span>
        </div>
        <div class="card-body" id="android-version-container">
          <div style="padding: 18px; color: var(--text-muted);">Loading version config...</div>
        </div>
      </div>

      <!-- TAB 4: General Parameters -->
      <div class="config-panel card" data-panel="params" style="display: none;">
        <div class="card-header">
          <div class="card-title"><i data-lucide="sliders" style="color: #06b6d4;"></i> App Parameters</div>
        </div>
        <div class="card-body" id="general-settings-container" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px;">
          <div style="padding: 18px; color: var(--text-muted);">Loading settings...</div>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  // Tab switching
  container.querySelectorAll('#config-tabs .pill-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const target = tabBtn.getAttribute('data-tab');
      container.querySelectorAll('#config-tabs .pill-tab').forEach((b) => b.classList.remove('active'));
      tabBtn.classList.add('active');
      container.querySelectorAll('.config-panel').forEach((panel) => {
        panel.style.display = panel.getAttribute('data-panel') === target ? '' : 'none';
      });
    });
  });

  // Wire reshuffle button
  container.querySelector('#btn-force-reshuffle')?.addEventListener('click', async () => {
    const btn = container.querySelector('#btn-force-reshuffle');
    if (!btn) return;
    btn.disabled = true;
    const origHtml = btn.innerHTML;
    btn.innerHTML = `<i data-lucide="loader" style="width: 14px; height: 14px; animation: spin 1s linear infinite;"></i> Reshuffling...`;
    if (window.lucide) window.lucide.createIcons();

    try {
      const newSalt = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await api.updateAppSetting('daily_shuffle_salt', newSalt);
      toast.success('Feed reshuffled for all devices');
    } catch (err) {
      toast.error(err.message || 'Failed to reshuffle');
    } finally {
      btn.disabled = false;
      btn.innerHTML = origHtml;
      if (window.lucide) window.lucide.createIcons();
    }
  });

  await Promise.all([
    fetchAndRenderConfig(container),
    fetchAndRenderAndroidVersion(container),
  ]);
}

async function fetchAndRenderAndroidVersion(container) {
  const wrap = container.querySelector('#android-version-container');
  if (!wrap) return;

  try {
    const res = await api.getAppVersions();
    const list = res.data || [];
    const android = list.find((v) => v.platform === 'ANDROID') || {
      platform: 'ANDROID',
      latestVersion: '1.0.0',
      minimumVersion: '1.0.0',
      forceUpdate: false,
      maintenanceMode: false,
      storeUrl: '',
      updateMessage: '',
    };

    wrap.innerHTML = `
      <form id="android-version-form" style="display: flex; flex-direction: column; gap: 16px;">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px;">
          <div class="form-group">
            <label class="form-label" for="ver-latest">Latest Version *</label>
            <input type="text" id="ver-latest" class="input-text" value="${escapeHtml(android.latestVersion || '1.0.0')}" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="ver-min">Minimum Supported *</label>
            <input type="text" id="ver-min" class="input-text" value="${escapeHtml(android.minimumVersion || '1.0.0')}" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="ver-store-url">Play Store URL</label>
            <input type="url" id="ver-store-url" class="input-text" placeholder="https://play.google.com/store/apps/details?id=..." value="${escapeHtml(android.storeUrl || '')}" />
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px;">
          <div class="toggle-switch" style="align-items: center;">
            <div>
              <div style="font-weight: 600; color: #fff; font-size: 0.9rem;">Force Update</div>
              <div style="font-size: 0.76rem; color: var(--text-secondary);">Require update before using app</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="ver-force" ${android.forceUpdate ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>

          <div class="toggle-switch" style="align-items: center;">
            <div>
              <div style="font-weight: 600; color: #fff; font-size: 0.9rem;">Maintenance Mode</div>
              <div style="font-size: 0.76rem; color: var(--text-secondary);">Show maintenance screen</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="ver-maintenance" ${android.maintenanceMode ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="ver-message">Update Prompt Message</label>
          <input type="text" id="ver-message" class="input-text" maxlength="500" placeholder="A new version is available on Google Play." value="${escapeHtml(android.updateMessage || '')}" />
        </div>

        <div style="display: flex; justify-content: flex-end;">
          <button type="submit" class="btn btn-primary" id="save-version-btn">
            <i data-lucide="save" style="width: 15px; height: 15px;"></i> Save Android Version
          </button>
        </div>
      </form>
    `;

    if (window.lucide) window.lucide.createIcons();

    const form = wrap.querySelector('#android-version-form');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = wrap.querySelector('#save-version-btn');
      const latestVersion = wrap.querySelector('#ver-latest').value.trim();
      const minimumVersion = wrap.querySelector('#ver-min').value.trim();
      const storeUrl = wrap.querySelector('#ver-store-url').value.trim();
      const updateMessage = wrap.querySelector('#ver-message').value.trim();
      const forceUpdate = wrap.querySelector('#ver-force').checked;
      const maintenanceMode = wrap.querySelector('#ver-maintenance').checked;

      if (!latestVersion || !minimumVersion) {
        toast.error('Version numbers are required');
        return;
      }

      const payload = {
        latestVersion,
        minimumVersion,
        forceUpdate,
        maintenanceMode,
        ...(storeUrl ? { storeUrl } : {}),
        ...(updateMessage ? { updateMessage } : {}),
      };

      saveBtn.disabled = true;
      try {
        await api.updateAppVersion('ANDROID', payload);
        toast.success('Android version saved');
      } catch (err) {
        toast.error(err.message || 'Failed to update Android version');
      } finally {
        saveBtn.disabled = false;
      }
    });
  } catch (err) {
    wrap.innerHTML = `<div style="color: #fb7185; padding: 12px;">Failed to load Android version config.</div>`;
  }
}

async function fetchAndRenderConfig(container) {
  try {
    const res = await api.getAppConfig();
    const settings = res.data || [];

    // 1. Shuffle Controls
    const shuffleMasterToggle = container.querySelector('#shuffle-master-toggle');
    const shuffleMasterLabel = container.querySelector('#shuffle-master-toggle-label');
    const shuffleStatusBadge = container.querySelector('#shuffle-status-badge');
    const shuffleIntervalSelect = container.querySelector('#shuffle-interval-select');

    const shuffleEnabledSetting = settings.find((s) => s.key === 'shuffle_enabled') || settings.find((s) => s.key === 'daily_shuffle_enabled');
    const isShuffleEnabled = shuffleEnabledSetting ? shuffleEnabledSetting.value !== 'false' : true;
    const intervalSetting = settings.find((s) => s.key === 'shuffle_interval');
    const currentInterval = intervalSetting?.value?.toUpperCase() || 'DAILY';

    if (shuffleMasterToggle && shuffleMasterLabel && shuffleStatusBadge) {
      shuffleMasterToggle.checked = isShuffleEnabled;
      shuffleMasterLabel.textContent = isShuffleEnabled ? 'ON' : 'OFF';
      shuffleStatusBadge.textContent = isShuffleEnabled ? 'ACTIVE' : 'DISABLED';
      shuffleStatusBadge.className = isShuffleEnabled ? 'badge badge-success' : 'badge badge-secondary';

      shuffleMasterToggle.addEventListener('change', async (e) => {
        const enabled = e.target.checked;
        const val = enabled ? 'true' : 'false';
        shuffleMasterLabel.textContent = enabled ? 'ON' : 'OFF';
        shuffleStatusBadge.textContent = enabled ? 'ACTIVE' : 'DISABLED';
        shuffleStatusBadge.className = enabled ? 'badge badge-success' : 'badge badge-secondary';

        try {
          await Promise.all([
            api.updateAppSetting('shuffle_enabled', val),
            api.updateAppSetting('daily_shuffle_enabled', val),
          ]);
          toast.success(`Feed shuffling ${enabled ? 'enabled' : 'disabled'}`);
        } catch (err) {
          toast.error(err.message || 'Failed to update shuffle state');
          e.target.checked = !enabled;
        }
      });
    }

    if (shuffleIntervalSelect) {
      shuffleIntervalSelect.value = currentInterval;
      shuffleIntervalSelect.addEventListener('change', async (e) => {
        const newInterval = e.target.value;
        try {
          await api.updateAppSetting('shuffle_interval', newInterval);
          toast.success(`Shuffle interval set to ${newInterval}`);
        } catch (err) {
          toast.error(err.message || 'Failed to update interval');
        }
      });
    }

    // Exclude dedicated/view-managed keys from generic Parameters list
    const excludedKeys = new Set([
      'shuffle_enabled',
      'daily_shuffle_enabled',
      'shuffle_interval',
      'daily_shuffle_salt',
      'top_pinned_prompt_ids',
      'playstore_listing_data',
      'ad_unit_profiles_v1',
    ]);

    const visibleSettings = settings.filter(
      (s) => !excludedKeys.has(s.key) && !s.key.startsWith('iap_')
    );
    const booleanFlags = visibleSettings.filter((s) => s.valueType === 'boolean' || s.value === 'true' || s.value === 'false');
    const textSettings = visibleSettings.filter((s) => s.valueType !== 'boolean' && s.value !== 'true' && s.value !== 'false');

    const flagsContainer = container.querySelector('#feature-flags-container');
    const settingsContainer = container.querySelector('#general-settings-container');

    if (flagsContainer) {
      flagsContainer.innerHTML = booleanFlags.length
        ? booleanFlags.map((f) => {
            const isChecked = f.value === 'true';
            return `
              <div class="toggle-switch" style="align-items: center;">
                <div>
                  <div style="font-weight: 600; color: #fff; font-size: 0.9rem;">${escapeHtml(formatSettingKey(f.key))}</div>
                  <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">${escapeHtml(f.description || f.key)}</div>
                </div>
                <label class="switch">
                  <input type="checkbox" class="setting-toggle-input" data-key="${escapeHtml(f.key)}" ${isChecked ? 'checked' : ''} />
                  <span class="slider"></span>
                </label>
              </div>
            `;
          }).join('')
        : `<div style="color: var(--text-muted);">No feature flags configured.</div>`;

      flagsContainer.querySelectorAll('.setting-toggle-input').forEach((input) => {
        input.addEventListener('change', async (e) => {
          const key = input.getAttribute('data-key');
          const newValue = e.target.checked ? 'true' : 'false';
          try {
            await api.updateAppSetting(key, newValue);
            toast.success(`${formatSettingKey(key)} set to ${newValue}`);
          } catch (err) {
            toast.error(err.message || 'Failed to update setting');
            e.target.checked = !e.target.checked;
          }
        });
      });
    }

    if (settingsContainer) {
      settingsContainer.innerHTML = textSettings.length
        ? textSettings.map((s) => `
            <div style="background: rgba(15, 23, 42, 0.6); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 14px; display: flex; flex-direction: column; gap: 8px;">
              <div style="display: flex; justify-content: space-between; align-items: baseline;">
                <label class="form-label" style="color: #fff; font-size: 0.88rem; margin: 0;">${escapeHtml(formatSettingKey(s.key))}</label>
                <span style="font-size: 0.7rem; color: var(--text-muted); font-family: monospace;">${escapeHtml(s.key)}</span>
              </div>
              <div style="display: flex; gap: 8px;">
                ${
                  (s.value || '').length > 80 || s.key.includes('message') || s.key.includes('text')
                    ? `<textarea id="input-setting-${escapeHtml(s.key)}" class="input-textarea" rows="2">${escapeHtml(s.value)}</textarea>`
                    : `<input type="text" id="input-setting-${escapeHtml(s.key)}" class="input-text" value="${escapeHtml(s.value)}" />`
                }
                <button class="btn btn-secondary btn-sm save-setting-btn" data-key="${escapeHtml(s.key)}" style="align-self: flex-start;">
                  <i data-lucide="check" style="width: 14px; height: 14px;"></i> Save
                </button>
              </div>
            </div>
          `).join('')
        : `<div style="color: var(--text-muted);">No additional parameters.</div>`;

      settingsContainer.querySelectorAll('.save-setting-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const key = btn.getAttribute('data-key');
          const inputEl = settingsContainer.querySelector(`#input-setting-${CSS.escape(key)}`);
          if (!inputEl) return;
          const val = inputEl.value.trim();

          btn.disabled = true;
          try {
            await api.updateAppSetting(key, val);
            toast.success(`Saved ${formatSettingKey(key)}`);
          } catch (err) {
            toast.error(err.message || 'Failed to update setting');
          } finally {
            btn.disabled = false;
          }
        });
      });
    }

    if (window.lucide) window.lucide.createIcons();
  } catch (err) {
    toast.error('Failed to load remote configuration');
  }
}

function formatSettingKey(key) {
  return String(key || '')
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
