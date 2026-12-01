import { api } from '../api.js';
import { toast } from '../toast.js';
import { escapeHtml } from '../utils.js';

let currentSearch = '';
let currentNotifFilter = '';
let currentPremiumFilter = '';
let currentUninstallFilter = '';
let currentSortBy = 'lastActiveAt';
let currentPage = 1;
const limit = 25;

let loadedUsers = [];
let totalUsersCount = 0;
let hasMore = true;
let isLoading = false;

export async function renderAppUsers(container) {
  currentPage = 1;
  loadedUsers = [];
  hasMore = true;
  isLoading = false;

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 22px;">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="view-title" style="display: flex; align-items: center; gap: 10px;">
            <i data-lucide="smartphone" style="width: 22px; height: 22px; color: var(--primary);"></i>
            App Users
          </h1>
          <p class="view-subtitle">Notifications, ad impressions, prompt views, Remove Ads &amp; install status</p>
        </div>
        <button id="refresh-app-users-btn" class="btn btn-secondary btn-sm">
          <i data-lucide="refresh-cw" style="width: 14px; height: 14px;"></i> Refresh
        </button>
      </div>

      <!-- Summary Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 14px;">
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #6366f1;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Total Users</div>
          <div id="stat-users-total" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #10b981;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Notifications On</div>
          <div id="stat-users-notif" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #f59e0b;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Remove Ads Bought</div>
          <div id="stat-users-premium" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #ef4444;" title="Detected when FCM reports NotRegistered on push send">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Likely Uninstalled</div>
          <div id="stat-users-uninstalled" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #38bdf8;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Prompts Shown</div>
          <div id="stat-users-prompts" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #a855f7;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Native Ads</div>
          <div id="stat-users-native" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #ec4899;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Interstitial Ads</div>
          <div id="stat-users-interstitial" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 14px 16px; border-left: 3px solid #14b8a6;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Rewarded Ads</div>
          <div id="stat-users-rewarded" style="font-size: 1.55rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
      </div>

      <!-- Filters & Infinite-Scroll Table -->
      <div class="card" style="padding: 0; overflow: hidden;">
        <div style="padding: 14px 18px; border-bottom: 1px solid var(--border-color); display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
          <div style="flex: 1; min-width: 210px; position: relative;">
            <i data-lucide="search" style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%); width: 15px; height: 15px; color: var(--text-muted);"></i>
            <input type="text" id="app-users-search" class="input-text" style="padding-left: 34px;" placeholder="Search Device ID or Model..." value="${escapeHtml(currentSearch)}" />
          </div>
          <select id="app-users-notif-filter" class="input-select" style="width: auto; min-width: 150px;">
            <option value="" ${currentNotifFilter === '' ? 'selected' : ''}>Notifications: All</option>
            <option value="true" ${currentNotifFilter === 'true' ? 'selected' : ''}>Notifications: On</option>
            <option value="false" ${currentNotifFilter === 'false' ? 'selected' : ''}>Notifications: Off</option>
          </select>
          <select id="app-users-premium-filter" class="input-select" style="width: auto; min-width: 160px;">
            <option value="" ${currentPremiumFilter === '' ? 'selected' : ''}>Remove Ads: All</option>
            <option value="true" ${currentPremiumFilter === 'true' ? 'selected' : ''}>Remove Ads: Purchased</option>
            <option value="false" ${currentPremiumFilter === 'false' ? 'selected' : ''}>Remove Ads: Free</option>
          </select>
          <select id="app-users-uninstall-filter" class="input-select" style="width: auto; min-width: 165px;">
            <option value="" ${currentUninstallFilter === '' ? 'selected' : ''}>App Status: All</option>
            <option value="false" ${currentUninstallFilter === 'false' ? 'selected' : ''}>App Status: Installed</option>
            <option value="true" ${currentUninstallFilter === 'true' ? 'selected' : ''}>Likely Uninstalled</option>
          </select>
          <select id="app-users-sort" class="input-select" style="width: auto; min-width: 165px;">
            <option value="lastActiveAt" ${currentSortBy === 'lastActiveAt' ? 'selected' : ''}>Sort: Last Active</option>
            <option value="promptViewCount" ${currentSortBy === 'promptViewCount' ? 'selected' : ''}>Sort: Prompts Shown</option>
            <option value="nativeAdCount" ${currentSortBy === 'nativeAdCount' ? 'selected' : ''}>Sort: Native Ads</option>
            <option value="interstitialAdCount" ${currentSortBy === 'interstitialAdCount' ? 'selected' : ''}>Sort: Interstitial Ads</option>
            <option value="rewardedAdCount" ${currentSortBy === 'rewardedAdCount' ? 'selected' : ''}>Sort: Rewarded Ads</option>
            <option value="createdAt" ${currentSortBy === 'createdAt' ? 'selected' : ''}>Sort: Newest</option>
          </select>
          <button id="app-users-reset-btn" class="btn btn-secondary btn-sm">Reset</button>
        </div>

        <div id="app-users-table-container" style="min-height: 240px;">
          <div style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            <i data-lucide="loader-2" class="spin" style="width: 26px; height: 26px; margin-bottom: 8px;"></i>
            <div>Loading users...</div>
          </div>
        </div>

        <!-- Bottom Infinite-Scroll Loading Indicator & Count -->
        <div id="app-users-scroll-footer" style="padding: 14px 18px; border-top: 1px solid var(--border-color); background: rgba(15, 23, 42, 0.4); display: flex; justify-content: center; align-items: center; min-height: 48px;">
          <span id="app-users-scroll-status" style="font-size: 0.82rem; color: var(--text-muted);"></span>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  container.querySelector('#refresh-app-users-btn')?.addEventListener('click', () => loadAppUsers(container, false));

  const searchInput = container.querySelector('#app-users-search');
  let searchTimeout;
  searchInput?.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      currentSearch = e.target.value.trim();
      loadAppUsers(container, false);
    }, 350);
  });

  const notifSelect = container.querySelector('#app-users-notif-filter');
  notifSelect?.addEventListener('change', (e) => {
    currentNotifFilter = e.target.value;
    loadAppUsers(container, false);
  });

  const premiumSelect = container.querySelector('#app-users-premium-filter');
  premiumSelect?.addEventListener('change', (e) => {
    currentPremiumFilter = e.target.value;
    loadAppUsers(container, false);
  });

  const uninstallSelect = container.querySelector('#app-users-uninstall-filter');
  uninstallSelect?.addEventListener('change', (e) => {
    currentUninstallFilter = e.target.value;
    loadAppUsers(container, false);
  });

  const sortSelect = container.querySelector('#app-users-sort');
  sortSelect?.addEventListener('change', (e) => {
    currentSortBy = e.target.value || 'lastActiveAt';
    loadAppUsers(container, false);
  });

  container.querySelector('#app-users-reset-btn')?.addEventListener('click', () => {
    currentSearch = '';
    currentNotifFilter = '';
    currentPremiumFilter = '';
    currentUninstallFilter = '';
    currentSortBy = 'lastActiveAt';
    if (searchInput) searchInput.value = '';
    if (notifSelect) notifSelect.value = '';
    if (premiumSelect) premiumSelect.value = '';
    if (uninstallSelect) uninstallSelect.value = '';
    if (sortSelect) sortSelect.value = 'lastActiveAt';
    loadAppUsers(container, false);
  });

  const handleScroll = () => {
    if (isLoading || !hasMore) return;
    const scrollBottom = window.innerHeight + window.scrollY;
    if (scrollBottom >= document.documentElement.scrollHeight - 280) {
      loadAppUsers(container, true);
    }
  };

  if (window.__appUsersScrollHandler) {
    window.removeEventListener('scroll', window.__appUsersScrollHandler);
  }
  window.__appUsersScrollHandler = handleScroll;
  window.addEventListener('scroll', handleScroll, { passive: true });

  await loadAppUsers(container, false);
}

function updateScrollFooter(container) {
  const footer = container.querySelector('#app-users-scroll-footer');
  if (!footer) return;

  if (isLoading) {
    footer.innerHTML = `
      <div style="display: inline-flex; align-items: center; gap: 10px; color: var(--primary); font-size: 0.85rem; font-weight: 600;">
        <i data-lucide="loader-2" class="spin" style="width: 18px; height: 18px;"></i>
        <span>Loading more users...</span>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  if (loadedUsers.length === 0) {
    footer.innerHTML = `<span style="font-size: 0.82rem; color: var(--text-muted);">0 users</span>`;
    return;
  }

  if (hasMore) {
    footer.innerHTML = `
      <span style="font-size: 0.82rem; color: var(--text-muted);">
        Showing ${loadedUsers.length} of ${totalUsersCount} &bull; Scroll down to load more
      </span>
    `;
  } else {
    footer.innerHTML = `
      <span style="font-size: 0.82rem; color: var(--text-muted);">
        Showing all ${loadedUsers.length} of ${totalUsersCount} users
      </span>
    `;
  }
}

function buildRowHtml(u) {
  const uid = u.uniqueId || 'Unknown';
  const shortUid = uid.length > 16 ? `${uid.slice(0, 8)}...${uid.slice(-6)}` : uid;
  const deviceMeta = [u.platform, u.deviceModel, u.appVersion ? `v${u.appVersion}` : null].filter(Boolean).join(' • ');
  const notifBadge = u.notificationsEnabled
    ? '<span class="badge badge-success">Enabled</span>'
    : '<span class="badge badge-secondary">Disabled</span>';
  const premiumBadge = u.isPremium
    ? '<span class="badge badge-warning">Purchased</span>'
    : '<span class="badge badge-secondary">Free</span>';
  const uninstallTitle = u.uninstalledAt
    ? `Detected via FCM NotRegistered on ${new Date(u.uninstalledAt).toLocaleString()}`
    : 'Active installation';
  const appStatusBadge = u.isUninstalled
    ? `<span class="badge badge-danger" title="${escapeHtml(uninstallTitle)}">Uninstalled</span>`
    : `<span class="badge badge-success" title="${escapeHtml(uninstallTitle)}">Installed</span>`;
  const lastActive = u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleString() : '—';

  return `
    <tr>
      <td>
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="font-family: monospace; font-size: 0.8rem;" title="${escapeHtml(uid)}">${escapeHtml(shortUid)}</span>
          <button class="btn-icon copy-app-uid-btn" data-uid="${escapeHtml(uid)}" title="Copy Device ID" style="width: 24px; height: 24px;">
            <i data-lucide="copy" style="width: 12px; height: 12px;"></i>
          </button>
        </div>
        ${deviceMeta ? `<div style="font-size: 0.72rem; color: var(--text-muted);">${escapeHtml(deviceMeta)}</div>` : ''}
      </td>
      <td>${appStatusBadge}</td>
      <td>${notifBadge}</td>
      <td>${premiumBadge}</td>
      <td style="text-align: right; font-weight: 700; color: #38bdf8;">${Number(u.promptViewCount || 0).toLocaleString()}</td>
      <td style="text-align: right; font-weight: 700; color: #c084fc;">${Number(u.nativeAdCount || 0).toLocaleString()}</td>
      <td style="text-align: right; font-weight: 700; color: #f472b6;">${Number(u.interstitialAdCount || 0).toLocaleString()}</td>
      <td style="text-align: right; font-weight: 700; color: #2dd4bf;">${Number(u.rewardedAdCount || 0).toLocaleString()}</td>
      <td style="font-size: 0.8rem; color: var(--text-muted); white-space: nowrap;">${escapeHtml(lastActive)}</td>
    </tr>
  `;
}

function bindCopyButtons(scopeEl) {
  scopeEl.querySelectorAll('.copy-app-uid-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.getAttribute('data-uid');
      if (uid && navigator.clipboard) {
        navigator.clipboard.writeText(uid);
        toast.success('Device ID copied');
      }
    });
  });
}

async function loadAppUsers(container, append = false) {
  if (isLoading) return;
  const tableContainer = container.querySelector('#app-users-table-container');
  if (!tableContainer) return;

  if (!append) {
    currentPage = 1;
    loadedUsers = [];
    hasMore = true;
  } else if (!hasMore) {
    return;
  }

  isLoading = true;
  updateScrollFooter(container);

  try {
    const params = {
      page: currentPage,
      limit,
      sortBy: currentSortBy,
      sortOrder: 'desc',
    };
    if (currentSearch) params.search = currentSearch;
    if (currentNotifFilter !== '') params.notificationsEnabled = currentNotifFilter;
    if (currentPremiumFilter !== '') params.isPremium = currentPremiumFilter;
    if (currentUninstallFilter !== '') params.isUninstalled = currentUninstallFilter;

    const res = await api.getAppUsers(params);
    const newItems = res?.data?.items || [];
    const summary = res?.data?.summary || {};
    totalUsersCount = res?.pagination?.total ?? (loadedUsers.length + newItems.length);

    loadedUsers = append ? [...loadedUsers, ...newItems] : newItems;
    hasMore = loadedUsers.length < totalUsersCount && newItems.length > 0;
    if (hasMore) {
      currentPage += 1;
    }

    const setText = (id, val) => {
      const el = container.querySelector(id);
      if (el) el.textContent = Number(val || 0).toLocaleString();
    };
    setText('#stat-users-total', summary.totalUsers);
    setText('#stat-users-notif', summary.notificationsEnabledUsers);
    setText('#stat-users-premium', summary.removeAdsPurchasedUsers);
    setText('#stat-users-uninstalled', summary.likelyUninstalledUsers);
    setText('#stat-users-prompts', summary.totalPromptViews);
    setText('#stat-users-native', summary.totalNativeAds);
    setText('#stat-users-interstitial', summary.totalInterstitialAds);
    setText('#stat-users-rewarded', summary.totalRewardedAds);

    if (loadedUsers.length === 0) {
      tableContainer.innerHTML = `
        <div style="text-align: center; padding: 52px 20px; color: var(--text-muted);">
          <i data-lucide="smartphone" style="width: 34px; height: 34px; margin-bottom: 8px; color: var(--primary);"></i>
          <div style="font-size: 1rem; color: #fff; font-weight: 600;">No App Users Found</div>
          <div style="font-size: 0.84rem; margin-top: 4px;">${currentSearch || currentNotifFilter || currentPremiumFilter || currentUninstallFilter ? 'No devices match current filters.' : 'No device installations recorded yet.'}</div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    let tbody = tableContainer.querySelector('#app-users-tbody');
    if (!append || !tbody) {
      tableContainer.innerHTML = `
        <div style="overflow-x: auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>User / Device</th>
                <th>App Status</th>
                <th>Notifications</th>
                <th>Remove Ads</th>
                <th style="text-align: right;">Prompts Shown</th>
                <th style="text-align: right;">Native Ads</th>
                <th style="text-align: right;">Interstitial Ads</th>
                <th style="text-align: right;">Rewarded Ads</th>
                <th>Last Active</th>
              </tr>
            </thead>
            <tbody id="app-users-tbody">
              ${loadedUsers.map(buildRowHtml).join('')}
            </tbody>
          </table>
        </div>
      `;
      bindCopyButtons(tableContainer);
    } else if (newItems.length > 0) {
      const wrapper = document.createElement('tbody');
      wrapper.innerHTML = newItems.map(buildRowHtml).join('');
      const addedNodes = Array.from(wrapper.children);
      addedNodes.forEach((tr) => tbody.appendChild(tr));
      bindCopyButtons(tbody);
    }

    if (window.lucide) window.lucide.createIcons();
  } catch (err) {
    if (!append) {
      tableContainer.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #f87171;">
          Failed to load app users: ${escapeHtml(err.message)}
        </div>
      `;
    } else {
      toast.error(`Failed to load more users: ${err.message}`);
    }
  } finally {
    isLoading = false;
    updateScrollFooter(container);
  }
}
