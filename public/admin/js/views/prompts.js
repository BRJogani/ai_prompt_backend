import { api, authState } from '../api.js';
import { modal } from '../modal.js';
import { toast } from '../toast.js';
import { escapeHtml } from '../utils.js';
import { openPinPromptDialog } from './topPinned.js';

const state = {
  prompts: [],
  pinnedIds: [],
  categories: [],
  aiTools: [],
  selectedIds: new Set(),
  page: 1,
  limit: 24,
  total: 0,
  categoryId: '',
  aiToolId: '',
  contentType: '',
  status: '',
  isPremium: '',
  isFeatured: '',
  isTrending: '',
  sortBy: 'recent',
  viewMode: localStorage.getItem('prompts_view_mode') || 'grid',
  gridCols: parseInt(localStorage.getItem('prompts_grid_cols') || '6', 10),
  activeMasonryCols: 0,
  colHeights: [],
  isLoadingMore: false,
  hasMore: true,
};

function getEffectiveMasonryCols() {
  const w = window.innerWidth;
  const target = state.gridCols || 6;
  if (w <= 550) return Math.min(target, 2);
  if (w <= 820) return Math.min(target, 3);
  if (w <= 1200) return Math.min(target, 4);
  return target;
}

function getMediaAspectRatio(mediaObj) {
  const w = Number(mediaObj?.width);
  const h = Number(mediaObj?.height);
  if (w > 0 && h > 0) {
    return { w, h, ratioHPerW: h / w };
  }
  return { w: 3, h: 4, ratioHPerW: 4 / 3 };
}

function canManagePrompts() {
  const role = authState.admin?.role || '';
  return role === 'SUPER_ADMIN' || role === 'CONTENT_ADMIN';
}

function getUncroppedImageUrl(m, width = 1600) {
  if (!m) return 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800';
  if (typeof m === 'string') {
    return m.replace(/\/c_thumb,g_auto[^\/]*\//, `/c_limit,w_${width}/`);
  }
  const url = m.mediaUrl || m.secureUrl || m.thumbnailUrl || '';
  if (url) {
    return url.replace(/\/c_thumb,g_auto[^\/]*\//, `/c_limit,w_${width}/`);
  }
  return 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800';
}

export async function renderPrompts(container, router, options = {}) {
  if (options && (options.refresh || options.categoryId !== undefined || options.status !== undefined)) {
    state.page = 1;
    state.categoryId = options.categoryId ?? '';
    state.aiToolId = '';
    state.contentType = '';
    state.status = options.status ?? '';
    state.isPremium = '';
    state.isFeatured = '';
    state.isTrending = '';
    state.sortBy = 'recent';
    state.selectedIds.clear();
  }

  const canManage = canManagePrompts();
  const hasActiveFilters = Boolean(
    state.categoryId ||
      state.aiToolId ||
      state.contentType ||
      state.status ||
      state.isPremium !== '' ||
      state.isFeatured !== '' ||
      state.isTrending !== '' ||
      state.sortBy !== 'recent'
  );

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 18px;">
      <!-- Header -->
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="page-header-title">Prompts</h1>
          <p style="font-size: 0.85rem; color: var(--text-secondary);">Browse, filter, and publish prompt visuals</p>
        </div>
        <div style="display: flex; gap: 10px;">
          <button class="btn btn-secondary" id="btn-refresh-prompts">
            <i data-lucide="refresh-cw" style="width: 15px; height: 15px;"></i> Refresh
          </button>
          <button class="btn btn-primary" id="btn-create-prompt">
            <i data-lucide="plus" style="width: 16px; height: 16px;"></i> New Prompt
          </button>
        </div>
      </div>

      <!-- Status Quick-Tabs + Filters + View Mode Bar -->
      <div class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 12px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
          <div class="pill-tabs" id="prompts-status-tabs">
            ${['', 'PUBLISHED', 'DRAFT', 'REVIEW', 'ARCHIVED'].map((st) => {
              const label = st === '' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase();
              return `<button type="button" class="pill-tab status-tab-btn ${state.status === st ? 'active' : ''}" data-status="${st}">${label}</button>`;
            }).join('')}
          </div>

          <div style="display: inline-flex; align-items: center; gap: 8px; margin-left: auto;">
            <div id="grid-columns-control" style="${state.viewMode === 'grid' ? 'display: inline-flex;' : 'display: none;'} align-items: center; gap: 6px;">
              <span style="font-size: 0.78rem; color: var(--text-muted);">Cols:</span>
              <select id="grid-columns-select" class="input-select" style="padding: 4px 8px; font-size: 0.8rem; height: 32px; width: auto;">
                ${[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option value="${n}" ${state.gridCols === n ? 'selected' : ''}>${n}</option>`).join('')}
              </select>
            </div>

            <div style="display: inline-flex; border: 1px solid var(--border-color); border-radius: var(--radius-md); overflow: hidden;">
              <button type="button" class="btn btn-sm ${state.viewMode === 'grid' ? 'btn-primary' : 'btn-secondary'}" id="btn-view-grid" title="Staggered Grid View" style="border-radius: 0; padding: 6px 11px;">
                <i data-lucide="grid" style="width: 15px; height: 15px;"></i> Grid
              </button>
              <button type="button" class="btn btn-sm ${state.viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}" id="btn-view-list" title="List View" style="border-radius: 0; padding: 6px 11px;">
                <i data-lucide="list" style="width: 15px; height: 15px;"></i> List
              </button>
            </div>
          </div>
        </div>

        <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
          <select id="filter-sort" class="input-select" style="width: auto; min-width: 170px;" title="Sort & Live Feed Mode">
            <option value="recent" ${state.sortBy === 'recent' ? 'selected' : ''}>Recent Prompts (Date ↓)</option>
            <option value="live" ${state.sortBy === 'live' ? 'selected' : ''}>Live Prompts (App Order)</option>
          </select>

          <select id="filter-category" class="input-select" style="width: auto; min-width: 165px;">
            <option value="">All Categories</option>
          </select>

          <select id="filter-aitool" class="input-select" style="width: auto; min-width: 145px;">
            <option value="">All AI Tools</option>
          </select>

          <select id="filter-format" class="input-select" style="width: auto; min-width: 125px;">
            <option value="" ${state.contentType === '' ? 'selected' : ''}>All Formats</option>
            <option value="IMAGE" ${state.contentType === 'IMAGE' ? 'selected' : ''}>Image</option>
            <option value="VIDEO" ${state.contentType === 'VIDEO' ? 'selected' : ''}>Video</option>
            <option value="BOTH" ${state.contentType === 'BOTH' ? 'selected' : ''}>Both</option>
          </select>

          <select id="filter-premium" class="input-select" style="width: auto; min-width: 120px;">
            <option value="" ${state.isPremium === '' ? 'selected' : ''}>All Tiers</option>
            <option value="false" ${state.isPremium === 'false' ? 'selected' : ''}>Free</option>
            <option value="true" ${state.isPremium === 'true' ? 'selected' : ''}>Premium</option>
          </select>

          <select id="filter-priority" class="input-select" style="width: auto; min-width: 130px;">
            <option value="" ${state.isFeatured === '' ? 'selected' : ''}>All Priority</option>
            <option value="true" ${state.isFeatured === 'true' ? 'selected' : ''}>Featured Only</option>
            <option value="false" ${state.isFeatured === 'false' ? 'selected' : ''}>Standard Only</option>
          </select>

          <select id="filter-trending" class="input-select" style="width: auto; min-width: 130px;">
            <option value="" ${state.isTrending === '' ? 'selected' : ''}>All Trending</option>
            <option value="true" ${state.isTrending === 'true' ? 'selected' : ''}>Trending Only</option>
            <option value="false" ${state.isTrending === 'false' ? 'selected' : ''}>Non-Trending</option>
          </select>

          ${hasActiveFilters ? `
            <button class="btn btn-secondary btn-sm" id="btn-clear-filters">
              <i data-lucide="x" style="width: 14px; height: 14px;"></i> Clear
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Bulk Actions Bar -->
      ${canManage ? `
        <div id="prompts-bulk-bar" class="card" style="display: none; padding: 10px 16px; border: 1px solid rgba(99, 102, 241, 0.45); background: rgba(30, 27, 75, 0.72); align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 12px;">
            <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 0.84rem; font-weight: 600; cursor: pointer;">
              <input type="checkbox" id="prompts-select-all-visible" style="accent-color: #6366f1;" />
              <span>Select all visible</span>
            </label>
            <span class="badge badge-info" id="bulk-selected-count">0 selected</span>
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button type="button" class="btn btn-secondary btn-sm bulk-action-btn" data-action="publish">Publish</button>
            <button type="button" class="btn btn-secondary btn-sm bulk-action-btn" data-action="draft">Set Draft</button>
            <button type="button" class="btn btn-secondary btn-sm bulk-action-btn" data-action="archive">Archive</button>
            <button type="button" class="btn btn-secondary btn-sm bulk-action-btn" data-action="premium">Set Pro</button>
            <button type="button" class="btn btn-secondary btn-sm bulk-action-btn" data-action="free">Set Free</button>
            <button type="button" class="btn btn-danger btn-sm bulk-action-btn" data-action="delete">Delete</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-bulk-clear">Clear</button>
          </div>
        </div>
      ` : ''}

      <!-- Prompts Content Card -->
      <div class="card" style="padding: 0; overflow: hidden;">
        <!-- Masonry Grid View (Default) -->
        <div id="prompts-grid-container" class="prompts-masonry-grid" style="${state.viewMode === 'grid' ? 'display: flex;' : 'display: none;'}">
          <div style="width: 100%; text-align: center; padding: 48px; color: var(--text-muted);">Loading prompts...</div>
        </div>

        <!-- List View -->
        <div class="table-responsive" id="prompts-table-container" style="${state.viewMode === 'list' ? '' : 'display: none;'}">
          <table class="data-table" style="margin: 0;">
            <thead>
              <tr>
                ${canManage ? `<th style="width: 34px;"><input type="checkbox" id="list-header-select-all" style="accent-color: #6366f1;" /></th>` : ''}
                <th style="width: 58px;">Preview</th>
                <th>Category &amp; Tool</th>
                <th>Format &amp; Flags</th>
                <th>Status</th>
                <th>Metrics</th>
                <th>Last Updated</th>
                <th style="text-align: right; width: 170px;">Actions</th>
              </tr>
            </thead>
            <tbody id="prompts-table-body">
              <tr><td colspan="${canManage ? 8 : 7}" style="text-align: center; padding: 40px; color: var(--text-muted);">Loading prompts...</td></tr>
            </tbody>
          </table>
        </div>

        <!-- Footer Status + Load More -->
        <div style="padding: 12px 18px; border-top: 1px solid var(--border-color); display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; background: rgba(0,0,0,0.15);">
          <span style="font-size: 0.84rem; color: var(--text-muted);" id="prompts-count-label">Showing 0 prompts</span>
          <div style="display: flex; align-items: center; gap: 10px;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-load-more-prompts" style="display: none;">
              Load More
            </button>
            <div id="prompts-scroll-loader" style="display: none; align-items: center; gap: 6px; color: var(--accent-cyan); font-size: 0.8rem; font-weight: 600;">
              <i data-lucide="loader" style="width: 15px; height: 15px; animation: spin 1s linear infinite;"></i> Loading...
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  bindPageControls(container, router);
  await loadAuxData(container);
  await Promise.all([fetchPinnedIds(), fetchPrompts(container, router)]);
}

async function fetchPinnedIds() {
  try {
    const res = await api.getTopPinnedPrompts();
    state.pinnedIds = res.data?.pinnedIds || [];
  } catch {
    state.pinnedIds = [];
  }
}

function bindPageControls(container, router) {
  container.querySelector('#btn-refresh-prompts')?.addEventListener('click', async () => {
    await Promise.all([fetchPinnedIds(), fetchPrompts(container, router)]);
  });

  container.querySelector('#btn-create-prompt')?.addEventListener('click', () => {
    router.navigate('prompt-editor', { returnTo: 'prompts' });
  });

  container.querySelectorAll('.status-tab-btn').forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextStatus = tab.getAttribute('data-status') || '';
      state.status = nextStatus;
      if (state.sortBy === 'live' && nextStatus !== 'PUBLISHED') {
        state.sortBy = 'recent';
      }
      state.page = 1;
      renderPrompts(container, router);
    });
  });

  container.querySelector('#filter-sort')?.addEventListener('change', (e) => {
    const nextSort = e.target.value || 'recent';
    state.sortBy = nextSort;
    if (nextSort === 'live') {
      state.status = 'PUBLISHED';
    }
    state.page = 1;
    renderPrompts(container, router);
  });

  const bindFilter = (id, key) => {
    container.querySelector(id)?.addEventListener('change', (e) => {
      state[key] = e.target.value;
      state.page = 1;
      renderPrompts(container, router);
    });
  };
  bindFilter('#filter-category', 'categoryId');
  bindFilter('#filter-aitool', 'aiToolId');
  bindFilter('#filter-format', 'contentType');
  bindFilter('#filter-premium', 'isPremium');
  bindFilter('#filter-priority', 'isFeatured');
  bindFilter('#filter-trending', 'isTrending');

  container.querySelector('#btn-clear-filters')?.addEventListener('click', () => {
    renderPrompts(container, router, { refresh: true });
  });

  // View Switcher + Grid Columns
  const colsControl = container.querySelector('#grid-columns-control');
  const gridWrap = container.querySelector('#prompts-grid-container');
  const tableWrap = container.querySelector('#prompts-table-container');
  const btnGrid = container.querySelector('#btn-view-grid');
  const btnList = container.querySelector('#btn-view-list');

  container.querySelector('#grid-columns-select')?.addEventListener('change', (e) => {
    state.gridCols = parseInt(e.target.value, 10) || 6;
    localStorage.setItem('prompts_grid_cols', String(state.gridCols));
    if (gridWrap && state.prompts.length) {
      layoutMasonryGrid(gridWrap, state.prompts, canManagePrompts(), { reset: true });
      if (window.lucide) window.lucide.createIcons();
      syncSelectionUI(container);
      bindPromptActionListeners(container, router);
    }
  });

  btnGrid?.addEventListener('click', () => {
    if (state.viewMode === 'grid') return;
    state.viewMode = 'grid';
    localStorage.setItem('prompts_view_mode', 'grid');
    btnGrid.className = 'btn btn-sm btn-primary';
    btnList.className = 'btn btn-sm btn-secondary';
    if (tableWrap) tableWrap.style.display = 'none';
    if (gridWrap) {
      gridWrap.style.display = 'flex';
      if (state.prompts.length && state.activeMasonryCols !== getEffectiveMasonryCols()) {
        layoutMasonryGrid(gridWrap, state.prompts, canManagePrompts(), { reset: true });
        if (window.lucide) window.lucide.createIcons();
        syncSelectionUI(container);
        bindPromptActionListeners(container, router);
      }
    }
    if (colsControl) colsControl.style.display = 'inline-flex';
  });

  btnList?.addEventListener('click', () => {
    if (state.viewMode === 'list') return;
    state.viewMode = 'list';
    localStorage.setItem('prompts_view_mode', 'list');
    btnList.className = 'btn btn-sm btn-primary';
    btnGrid.className = 'btn btn-sm btn-secondary';
    if (tableWrap) tableWrap.style.display = '';
    if (gridWrap) gridWrap.style.display = 'none';
    if (colsControl) colsControl.style.display = 'none';
  });

  // Bulk select-all & actions
  const toggleSelectAllVisible = (checked) => {
    state.prompts.forEach((p) => {
      if (checked) state.selectedIds.add(p.id);
      else state.selectedIds.delete(p.id);
    });
    syncSelectionUI(container);
  };
  container.querySelector('#prompts-select-all-visible')?.addEventListener('change', (e) => toggleSelectAllVisible(e.target.checked));
  container.querySelector('#list-header-select-all')?.addEventListener('change', (e) => toggleSelectAllVisible(e.target.checked));
  container.querySelector('#btn-bulk-clear')?.addEventListener('click', () => {
    state.selectedIds.clear();
    syncSelectionUI(container);
  });
  container.querySelectorAll('.bulk-action-btn').forEach((btn) => {
    btn.addEventListener('click', () => runBulkAction(container, router, btn.getAttribute('data-action')));
  });

  // Load More button + Infinite scroll
  container.querySelector('#btn-load-more-prompts')?.addEventListener('click', () => loadMorePrompts(container, router));

  const handleScroll = () => {
    if (state.isLoadingMore || !state.hasMore) return;
    const scrollPosition = window.innerHeight + window.scrollY;
    if (scrollPosition >= document.documentElement.scrollHeight - 360) {
      loadMorePrompts(container, router);
    }
  };
  if (window.__promptsScrollHandler) {
    window.removeEventListener('scroll', window.__promptsScrollHandler);
  }
  window.__promptsScrollHandler = handleScroll;
  window.addEventListener('scroll', handleScroll, { passive: true });

  let resizeTimer = null;
  const handleResize = () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const targetGrid = container.querySelector('#prompts-grid-container');
      if (!targetGrid || state.viewMode !== 'grid' || !state.prompts.length) return;
      if (state.activeMasonryCols !== getEffectiveMasonryCols()) {
        layoutMasonryGrid(targetGrid, state.prompts, canManagePrompts(), { reset: true });
        if (window.lucide) window.lucide.createIcons();
        syncSelectionUI(container);
        bindPromptActionListeners(container, router);
      }
    }, 150);
  };
  if (window.__promptsResizeHandler) {
    window.removeEventListener('resize', window.__promptsResizeHandler);
  }
  window.__promptsResizeHandler = handleResize;
  window.addEventListener('resize', handleResize, { passive: true });
}

function syncSelectionUI(container) {
  const count = state.selectedIds.size;
  const bulkBar = container.querySelector('#prompts-bulk-bar');
  const countEl = container.querySelector('#bulk-selected-count');
  if (bulkBar) bulkBar.style.display = count > 0 ? 'flex' : 'none';
  if (countEl) countEl.textContent = `${count} selected`;

  const allVisibleSelected = state.prompts.length > 0 && state.prompts.every((p) => state.selectedIds.has(p.id));
  ['#prompts-select-all-visible', '#list-header-select-all'].forEach((sel) => {
    const el = container.querySelector(sel);
    if (el) el.checked = allVisibleSelected;
  });

  container.querySelectorAll('.prompt-select-checkbox').forEach((cb) => {
    cb.checked = state.selectedIds.has(cb.getAttribute('data-id'));
  });
}

async function runBulkAction(container, router, action) {
  const ids = Array.from(state.selectedIds);
  if (!ids.length) return;

  const exec = async () => {
    const ops = {
      publish: (id) => api.publishPrompt(id),
      draft: (id) => api.unpublishPrompt(id),
      archive: (id) => api.archivePrompt(id),
      premium: (id) => api.setPromptFlags(id, { isPremium: true }),
      free: (id) => api.setPromptFlags(id, { isPremium: false }),
      delete: (id) => api.deletePrompt(id),
    };
    const fn = ops[action];
    if (!fn) return;
    await Promise.all(ids.map((id) => fn(id)));
    state.selectedIds.clear();
    toast.success(`Updated ${ids.length} prompt(s)`);
    await Promise.all([fetchPinnedIds(), fetchPrompts(container, router)]);
  };

  if (action === 'delete') {
    modal.confirm({
      title: 'Delete Selected Prompts',
      message: `Delete <strong>${ids.length}</strong> selected prompt(s)? This cannot be undone.`,
      confirmText: 'Delete All',
      confirmType: 'danger',
      onConfirm: async () => {
        try {
          await exec();
        } catch (err) {
          toast.error(err.message || 'Bulk delete failed');
          throw err;
        }
      },
    });
    return;
  }

  try {
    await exec();
  } catch (err) {
    toast.error(err.message || 'Bulk action failed');
  }
}

async function loadAuxData(container) {
  try {
    const [catRes, toolsRes] = await Promise.all([
      api.getCategories().catch(() => ({ data: [] })),
      api.getAiTools().catch(() => ({ data: [] })),
    ]);

    state.categories = catRes.data || [];
    state.aiTools = toolsRes.data || [];

    const catSelect = container.querySelector('#filter-category');
    if (catSelect) {
      catSelect.innerHTML = `<option value="">All Categories</option>` +
        state.categories.map((c) => `<option value="${c.id}" ${state.categoryId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
    }

    const toolSelect = container.querySelector('#filter-aitool');
    if (toolSelect) {
      toolSelect.innerHTML = `<option value="">All AI Tools</option>` +
        state.aiTools.map((t) => `<option value="${t.id}" ${state.aiToolId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('');
    }
  } catch (err) {
    console.error('Failed to load filter data', err);
  }
}

async function loadMorePrompts(container, router) {
  if (state.isLoadingMore || !state.hasMore) return;
  state.isLoadingMore = true;
  state.page += 1;
  const loader = container.querySelector('#prompts-scroll-loader');
  if (loader) loader.style.display = 'inline-flex';

  try {
    await fetchPrompts(container, router, true);
  } catch {
    state.page -= 1;
  } finally {
    state.isLoadingMore = false;
    if (loader) loader.style.display = 'none';
  }
}

function formatPromptCategories(p) {
  if (Array.isArray(p.categories) && p.categories.length) {
    return p.categories.map((c) => c.name).filter(Boolean).join(', ');
  }
  return p.category ? p.category.name : 'Uncategorized';
}

function formatPromptDate(dateValue) {
  if (!dateValue) return '—';
  const dt = new Date(dateValue);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function buildDateTooltip(p) {
  const parts = [];
  if (p.createdAt) parts.push(`Created: ${new Date(p.createdAt).toLocaleString()}`);
  if (p.updatedAt) parts.push(`Updated: ${new Date(p.updatedAt).toLocaleString()}`);
  return parts.join('\n');
}

function renderPremiumStarHtml(p, canManage, size = 14) {
  if (!p.isPremium) return '';
  if (canManage) {
    return `
      <button type="button" class="toggle-premium-btn" data-id="${p.id}" data-val="true" title="Premium Prompt (click to unset)" style="display: inline-flex; align-items: center; justify-content: center; width: ${size + 8}px; height: ${size + 8}px; border-radius: 6px; border: 1px solid rgba(251, 191, 36, 0.55); background: rgba(15, 23, 42, 0.85); color: #fbbf24; padding: 0; cursor: pointer; backdrop-filter: blur(4px);">
        <i data-lucide="star" style="width: ${size}px; height: ${size}px; fill: #fbbf24; color: #fbbf24;"></i>
      </button>
    `;
  }
  return `
    <span title="Premium Prompt" style="display: inline-flex; align-items: center; justify-content: center; width: ${size + 8}px; height: ${size + 8}px; border-radius: 6px; border: 1px solid rgba(251, 191, 36, 0.55); background: rgba(15, 23, 42, 0.85); color: #fbbf24;">
      <i data-lucide="star" style="width: ${size}px; height: ${size}px; fill: #fbbf24; color: #fbbf24;"></i>
    </span>
  `;
}

function renderPromptRowHtml(p, canManage) {
  const thumbUrl = p.media && p.media.length ? getUncroppedImageUrl(p.media[0]) : 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800';
  const isPinned = state.pinnedIds.includes(p.id);
  const pinRank = isPinned ? state.pinnedIds.indexOf(p.id) + 1 : 0;
  const isPublished = p.status === 'PUBLISHED';
  const catName = escapeHtml(formatPromptCategories(p));
  const displayDate = formatPromptDate(p.updatedAt || p.createdAt);
  const dateTooltip = buildDateTooltip(p);

  return `
    <tr data-id="${p.id}">
      ${canManage ? `
        <td>
          <div style="display: inline-flex; align-items: center; gap: 6px;">
            <input type="checkbox" class="prompt-select-checkbox" data-id="${p.id}" ${state.selectedIds.has(p.id) ? 'checked' : ''} style="accent-color: #6366f1;" />
            ${renderPremiumStarHtml(p, canManage, 12)}
          </div>
        </td>
      ` : ''}
      <td>
        <img src="${escapeHtml(thumbUrl)}" class="thumbnail-preview prompt-thumbnail-click" alt="${catName}" data-full-url="${escapeHtml(thumbUrl)}" data-title="${catName}" />
      </td>
      <td>
        <div style="font-weight: 600; color: var(--accent-cyan); font-size: 0.9rem;">${catName}</div>
        ${p.aiTool ? `<div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">${escapeHtml(p.aiTool.name)}</div>` : ''}
      </td>
      <td>
        <div style="display: flex; gap: 4px; flex-wrap: wrap; align-items: center;">
          <span class="badge badge-cyan">${escapeHtml(p.contentType || 'IMAGE')}</span>
          ${isPinned ? `<span class="badge badge-warning">#${pinRank}</span>` : ''}
          ${p.isPremium ? `
            <button type="button" class="badge badge-warning ${canManage ? 'toggle-premium-btn' : ''}" data-id="${p.id}" data-val="true" style="${canManage ? 'cursor: pointer;' : ''}" title="${canManage ? 'Click to toggle Standard/Pro' : 'Premium'}">
              ★ PRO
            </button>
          ` : ''}
          <button type="button" class="badge ${p.isTrending ? 'badge-emerald' : 'badge-neutral'} ${canManage ? 'toggle-trending-btn' : ''}" data-id="${p.id}" data-val="${Boolean(p.isTrending)}" style="${canManage ? 'cursor: pointer;' : ''}" title="${canManage ? 'Click to toggle Trending' : ''}">
            ${p.isTrending ? '🔥 Trending' : 'Normal'}
          </button>
        </div>
      </td>
      <td>
        ${canManage ? `
          <label class="switch switch-sm" title="${escapeHtml(p.status || 'DRAFT')} (click to publish/draft)">
            <input type="checkbox" class="prompt-status-toggle" data-id="${p.id}" ${isPublished ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        ` : `<span class="badge ${isPublished ? 'badge-success' : 'badge-neutral'}">${escapeHtml(p.status || 'DRAFT')}</span>`}
      </td>
      <td style="font-size: 0.78rem; color: var(--text-secondary); white-space: nowrap;">
        📋 ${p.copyCount ?? 0} &bull; 👁️ ${p.viewCount ?? 0}
      </td>
      <td style="font-size: 0.76rem; color: var(--text-muted); white-space: nowrap;" title="${escapeHtml(dateTooltip)}">
        ${escapeHtml(displayDate)}
      </td>
      <td style="text-align: right; white-space: nowrap;">
        <div style="display: inline-flex; gap: 5px; align-items: center;">
          ${canManage ? `
            <button class="btn-icon toggle-pin-action-btn" data-id="${p.id}" title="${isPinned ? 'Unpin' : 'Pin to top'}" style="${isPinned ? 'color: #fbbf24; border-color: rgba(245,158,11,0.5);' : ''}">
              <i data-lucide="pin" style="width: 14px; height: 14px;"></i>
            </button>
          ` : ''}
          <button class="btn-icon preview-prompt-btn" data-id="${p.id}" title="Quick Preview">
            <i data-lucide="eye" style="width: 14px; height: 14px;"></i>
          </button>
          <button class="btn-icon edit-prompt-btn" data-id="${p.id}" title="Edit">
            <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
          </button>
          ${canManage ? `
            <button class="btn-icon delete-prompt-btn" data-id="${p.id}" title="Delete" style="color: #fb7185;">
              <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
            </button>
          ` : ''}
        </div>
      </td>
    </tr>
  `;
}

function renderPromptGridCardHtml(p, canManage) {
  const firstMedia = p.media && p.media.length ? p.media[0] : null;
  const thumbUrl = firstMedia ? getUncroppedImageUrl(firstMedia, 520) : 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=520';
  const fullUrl = firstMedia ? getUncroppedImageUrl(firstMedia, 1600) : thumbUrl;
  const aspect = getMediaAspectRatio(firstMedia);
  const isPinned = state.pinnedIds.includes(p.id);
  const pinRank = isPinned ? state.pinnedIds.indexOf(p.id) + 1 : 0;
  const isPublished = p.status === 'PUBLISHED';
  const catName = escapeHtml(formatPromptCategories(p));
  const displayDate = formatPromptDate(p.updatedAt || p.createdAt);
  const dateTooltip = buildDateTooltip(p);

  return `
    <div class="prompt-grid-item" data-id="${p.id}">
      <div class="prompt-grid-thumb" style="aspect-ratio: ${aspect.w} / ${aspect.h};">
        <img src="${escapeHtml(thumbUrl)}" class="prompt-thumbnail-click" alt="${catName}" data-full-url="${escapeHtml(fullUrl)}" data-title="${catName}" loading="lazy" decoding="async" style="cursor: pointer;" />
        <div style="position: absolute; top: 8px; left: 8px; display: flex; align-items: center; gap: 5px;">
          ${canManage ? `<input type="checkbox" class="prompt-select-checkbox" data-id="${p.id}" ${state.selectedIds.has(p.id) ? 'checked' : ''} style="accent-color: #6366f1; width: 15px; height: 15px; cursor: pointer;" />` : ''}
          ${renderPremiumStarHtml(p, canManage, 13)}
          ${isPinned ? `<span class="badge" style="background: #f59e0b; color: #000; font-weight: 800; font-size: 0.66rem; padding: 1px 6px;">#${pinRank}</span>` : ''}
          ${p.contentType && p.contentType !== 'IMAGE' ? `<span class="badge badge-cyan" style="font-size: 0.64rem; padding: 1px 5px;">${escapeHtml(p.contentType)}</span>` : ''}
        </div>
        ${canManage ? `
          <div style="position: absolute; top: 8px; right: 8px; background: rgba(10, 15, 29, 0.72); backdrop-filter: blur(6px); padding: 4px 6px; border-radius: 20px; display: flex; align-items: center;">
            <label class="switch switch-sm" title="${escapeHtml(p.status || 'DRAFT')} (click to toggle Published / Draft)">
              <input type="checkbox" class="prompt-status-toggle" data-id="${p.id}" ${isPublished ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>
        ` : ''}
        <div class="prompt-overlay-stats">
          📋 ${p.copyCount ?? 0} &bull; 👁️ ${p.viewCount ?? 0}
        </div>
      </div>

      <div style="padding: 9px 10px; display: flex; flex-direction: column; gap: 7px;">
        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; min-width: 0;">
          <span style="font-size: 0.78rem; color: var(--accent-cyan); font-weight: 600; line-height: 1.3; word-break: break-word; flex: 1; min-width: 0;" title="${catName}">${catName}</span>
          <span style="font-size: 0.69rem; color: var(--text-muted); white-space: nowrap; flex-shrink: 0; padding-top: 1px;" title="${escapeHtml(dateTooltip)}">${escapeHtml(displayDate)}</span>
        </div>
        <div style="border-top: 1px solid rgba(255, 255, 255, 0.06); padding-top: 7px; display: flex; align-items: center; justify-content: space-between; gap: 6px;">
          <span style="font-size: 0.7rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0;">
            ${p.aiTool ? escapeHtml(p.aiTool.name) : ''}
          </span>
          <div style="display: inline-flex; gap: 4px; flex-shrink: 0;">
            ${canManage ? `
              <button class="btn-icon toggle-pin-action-btn" data-id="${p.id}" title="${isPinned ? 'Unpin' : 'Pin'}" style="width: 25px; height: 25px; ${isPinned ? 'color: #fbbf24; border-color: rgba(245,158,11,0.5);' : ''}">
                <i data-lucide="pin" style="width: 12px; height: 12px;"></i>
              </button>
            ` : ''}
            <button class="btn-icon preview-prompt-btn" data-id="${p.id}" title="Quick Preview" style="width: 25px; height: 25px;">
              <i data-lucide="eye" style="width: 12px; height: 12px;"></i>
            </button>
            <button class="btn-icon edit-prompt-btn" data-id="${p.id}" title="Edit" style="width: 25px; height: 25px;">
              <i data-lucide="edit-3" style="width: 12px; height: 12px;"></i>
            </button>
            ${canManage ? `
              <button class="btn-icon delete-prompt-btn" data-id="${p.id}" title="Delete" style="width: 25px; height: 25px; color: #fb7185;">
                <i data-lucide="trash-2" style="width: 12px; height: 12px;"></i>
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
}

function layoutMasonryGrid(gridContainer, items, canManage, { reset = false } = {}) {
  const colsCount = getEffectiveMasonryCols();
  let colElements = Array.from(gridContainer.querySelectorAll('.prompts-masonry-col'));

  if (reset || colElements.length !== colsCount || state.activeMasonryCols !== colsCount) {
    gridContainer.innerHTML = Array.from({ length: colsCount }, (_, idx) => `<div class="prompts-masonry-col" data-col="${idx}"></div>`).join('');
    colElements = Array.from(gridContainer.querySelectorAll('.prompts-masonry-col'));
    state.colHeights = new Array(colsCount).fill(0);
    state.activeMasonryCols = colsCount;
  }

  const colBuckets = Array.from({ length: colsCount }, () => []);
  for (const item of items) {
    let minIdx = 0;
    for (let i = 1; i < colsCount; i++) {
      if (state.colHeights[i] < state.colHeights[minIdx]) {
        minIdx = i;
      }
    }
    const aspect = getMediaAspectRatio(item.media && item.media.length ? item.media[0] : null);
    state.colHeights[minIdx] += aspect.ratioHPerW + 0.35;
    colBuckets[minIdx].push(renderPromptGridCardHtml(item, canManage));
  }

  colBuckets.forEach((cards, idx) => {
    if (cards.length && colElements[idx]) {
      colElements[idx].insertAdjacentHTML('beforeend', cards.join(''));
    }
  });
}

async function fetchPrompts(container, router, append = false) {
  const tbody = container.querySelector('#prompts-table-body');
  const gridContainer = container.querySelector('#prompts-grid-container');
  const loadMoreBtn = container.querySelector('#btn-load-more-prompts');
  if (!tbody || !gridContainer) return;

  if (!append) {
    state.page = 1;
    state.hasMore = true;
  }

  try {
    const params = {
      page: state.page,
      limit: state.limit,
      sortBy: state.sortBy,
      ...(state.categoryId ? { categoryId: state.categoryId } : {}),
      ...(state.aiToolId ? { aiToolId: state.aiToolId } : {}),
      ...(state.contentType ? { contentType: state.contentType } : {}),
      ...(state.status ? { status: state.status } : {}),
      ...(state.isPremium !== '' ? { isPremium: state.isPremium === 'true' } : {}),
      ...(state.isFeatured !== '' ? { isFeatured: state.isFeatured === 'true' } : {}),
      ...(state.isTrending !== '' ? { isTrending: state.isTrending === 'true' } : {}),
    };

    const res = await api.getPrompts(params);
    const newItems = res.data || [];
    state.total = res.pagination ? res.pagination.total : newItems.length;
    state.prompts = append ? [...state.prompts, ...newItems] : newItems;
    state.hasMore = state.prompts.length < state.total && newItems.length > 0;

    const canManage = canManagePrompts();
    const countLabel = container.querySelector('#prompts-count-label');
    if (countLabel) {
      countLabel.textContent = `Showing ${state.prompts.length} of ${state.total} prompts`;
    }
    if (loadMoreBtn) {
      loadMoreBtn.style.display = state.hasMore ? 'inline-flex' : 'none';
    }

    if (!state.prompts.length) {
      const emptyHtml = 'No prompts found matching the selected filters.';
      tbody.innerHTML = `<tr><td colspan="${canManage ? 8 : 7}" style="text-align: center; padding: 48px; color: var(--text-muted);">${emptyHtml}</td></tr>`;
      gridContainer.innerHTML = `<div style="width: 100%; text-align: center; padding: 48px; color: var(--text-muted);">${emptyHtml}</div>`;
      state.colHeights = [];
      syncSelectionUI(container);
      return;
    }

    if (append) {
      tbody.insertAdjacentHTML('beforeend', newItems.map((p) => renderPromptRowHtml(p, canManage)).join(''));
      layoutMasonryGrid(gridContainer, newItems, canManage, { reset: false });
    } else {
      tbody.innerHTML = state.prompts.map((p) => renderPromptRowHtml(p, canManage)).join('');
      layoutMasonryGrid(gridContainer, state.prompts, canManage, { reset: true });
    }

    if (window.lucide) window.lucide.createIcons();
    syncSelectionUI(container);
    bindPromptActionListeners(container, router);
  } catch {
    toast.error('Failed to load prompts');
  }
}

function openQuickPreviewModal(prompt, router) {
  const thumbUrl = prompt.media && prompt.media.length ? getUncroppedImageUrl(prompt.media[0]) : '';
  const updatedText = prompt.updatedAt ? new Date(prompt.updatedAt).toLocaleString() : '—';
  const catList = Array.isArray(prompt.categories) && prompt.categories.length
    ? prompt.categories
    : (prompt.category ? [prompt.category] : []);
  const bodyHtml = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      ${thumbUrl ? `
        <div style="border-radius: var(--radius-md); overflow: hidden; background: #090d16; border: 1px solid var(--border-subtle); max-height: 280px; display: flex; justify-content: center;">
          <img src="${escapeHtml(thumbUrl)}" style="max-height: 280px; object-fit: contain;" />
        </div>
      ` : ''}
      <div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center;">
        ${catList.length ? catList.map((c) => `<span class="badge badge-cyan">${escapeHtml(c.name)}</span>`).join('') : '<span class="badge badge-cyan">Uncategorized</span>'}
        ${prompt.aiTool ? `<span class="badge badge-purple">${escapeHtml(prompt.aiTool.name)}</span>` : ''}
        ${prompt.isPremium ? '<span class="badge badge-warning">★ PRO</span>' : ''}
        <span class="badge badge-neutral">${escapeHtml(prompt.status || 'DRAFT')}</span>
        <span style="margin-left: auto; font-size: 0.78rem; color: var(--text-muted);">📋 ${prompt.copyCount ?? 0} &bull; 👁️ ${prompt.viewCount ?? 0} &bull; ❤️ ${prompt.favoriteCount ?? 0}</span>
      </div>
      <div style="font-size: 0.76rem; color: var(--text-muted);">Last Updated: <strong style="color: var(--text-secondary);">${escapeHtml(updatedText)}</strong></div>
      <div>
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
          <span style="font-size: 0.76rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Prompt Text</span>
          <button type="button" class="btn btn-secondary btn-sm" id="modal-copy-prompt-btn" style="padding: 3px 10px; font-size: 0.75rem;">
            <i data-lucide="clipboard" style="width: 13px; height: 13px;"></i> Copy Text
          </button>
        </div>
        <pre style="background: rgba(15,23,42,0.8); border: 1px solid var(--border-subtle); padding: 12px; border-radius: 8px; font-family: monospace; font-size: 0.82rem; color: #e2e8f0; white-space: pre-wrap; max-height: 180px; overflow-y: auto; line-height: 1.5;">${escapeHtml(prompt.promptText || '')}</pre>
      </div>
      ${prompt.description ? `<div style="font-size: 0.82rem; color: var(--text-secondary);">${escapeHtml(prompt.description)}</div>` : ''}
    </div>
  `;

  modal.dialog({
    title: 'Prompt Details',
    bodyHtml,
    confirmText: 'Edit Prompt',
    cancelText: 'Close',
    maxWidth: '620px',
    onConfirm: async () => {
      router.navigate('prompt-editor', { id: prompt.id, returnTo: 'prompts' });
    },
  });

  setTimeout(() => {
    document.getElementById('modal-copy-prompt-btn')?.addEventListener('click', () => {
      navigator.clipboard.writeText(prompt.promptText || '');
      toast.success('Prompt text copied');
    });
  }, 30);
}

function bindPromptActionListeners(container, router) {
  container.querySelectorAll('.prompt-select-checkbox').forEach((cb) => {
    cb.onchange = () => {
      const id = cb.getAttribute('data-id');
      if (cb.checked) state.selectedIds.add(id);
      else state.selectedIds.delete(id);
      syncSelectionUI(container);
    };
  });

  container.querySelectorAll('.prompt-status-toggle').forEach((toggle) => {
    toggle.onchange = async () => {
      const id = toggle.getAttribute('data-id');
      const isChecked = toggle.checked;
      try {
        if (isChecked) await api.publishPrompt(id);
        else await api.unpublishPrompt(id);
        const nextStatus = isChecked ? 'PUBLISHED' : 'DRAFT';
        const p = state.prompts.find((pr) => pr.id === id);
        if (p) p.status = nextStatus;
        container.querySelectorAll(`.prompt-status-toggle[data-id="${id}"]`).forEach((el) => { el.checked = isChecked; });
        toast.success(`Prompt set to ${nextStatus}`);
      } catch (err) {
        container.querySelectorAll(`.prompt-status-toggle[data-id="${id}"]`).forEach((el) => { el.checked = !isChecked; });
        toast.error(err.message || 'Failed to update status');
      }
    };
  });

  const bindFlagToggle = (selector, flagKey, onLabel, offLabel) => {
    container.querySelectorAll(selector).forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-id');
        const currVal = btn.getAttribute('data-val') === 'true';
        const nextVal = !currVal;
        try {
          await api.setPromptFlags(id, { [flagKey]: nextVal });
          const p = state.prompts.find((pr) => pr.id === id);
          if (p) p[flagKey] = nextVal;
          toast.success(`${nextVal ? onLabel : offLabel}`);
          await fetchPrompts(container, router);
        } catch (err) {
          toast.error(err.message || 'Failed to update flag');
        }
      };
    });
  };
  bindFlagToggle('.toggle-premium-btn', 'isPremium', 'Marked as PRO', 'Marked as FREE');
  bindFlagToggle('.toggle-trending-btn', 'isTrending', 'Marked as Trending', 'Removed Trending');

  container.querySelectorAll('.prompt-thumbnail-click').forEach((img) => {
    img.onclick = (e) => {
      e.stopPropagation();
      modal.imageLightbox(img.getAttribute('data-full-url'), img.getAttribute('data-title') || 'Prompt Preview');
    };
  });

  container.querySelectorAll('.toggle-pin-action-btn').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const promptId = btn.getAttribute('data-id');
      const isPinned = state.pinnedIds.includes(promptId);
      if (isPinned) {
        try {
          const res = await api.toggleTopPinnedPrompt(promptId);
          toast.success(res.message || 'Prompt unpinned');
          await Promise.all([fetchPinnedIds(), fetchPrompts(container, router)]);
        } catch (err) {
          toast.error(err.message || 'Failed to unpin');
        }
        return;
      }

      const promptObj = state.prompts.find((p) => p.id === promptId) || { id: promptId };
      openPinPromptDialog(promptObj, {
        title: 'Pin Prompt to Showcase',
        confirmText: 'Pin to Top',
        onSave: async (schedulePayload) => {
          await api.toggleTopPinnedPrompt(promptId, schedulePayload);
          toast.success(
            schedulePayload.endDate
              ? `Pinned until ${schedulePayload.endDate}`
              : schedulePayload.startDate
              ? `Scheduled pin from ${schedulePayload.startDate}`
              : 'Prompt pinned to top showcase',
          );
          await Promise.all([fetchPinnedIds(), fetchPrompts(container, router)]);
        },
      });
    };
  });

  container.querySelectorAll('.preview-prompt-btn').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const prompt = state.prompts.find((p) => p.id === btn.getAttribute('data-id'));
      if (prompt) openQuickPreviewModal(prompt, router);
    };
  });

  container.querySelectorAll('.edit-prompt-btn').forEach((btn) => {
    btn.onclick = () => {
      router.navigate('prompt-editor', { id: btn.getAttribute('data-id'), returnTo: 'prompts' });
    };
  });

  container.querySelectorAll('.delete-prompt-btn').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute('data-id');
      const prompt = state.prompts.find((p) => p.id === id);
      modal.confirm({
        title: 'Delete Prompt',
        message: `Delete this <strong>${escapeHtml(prompt?.category?.name || 'Prompt')}</strong> item? This cannot be undone.`,
        confirmText: 'Delete',
        confirmType: 'danger',
        onConfirm: async () => {
          try {
            await api.deletePrompt(id);
            state.selectedIds.delete(id);
            toast.success('Prompt deleted');
            await Promise.all([fetchPinnedIds(), fetchPrompts(container, router)]);
          } catch (err) {
            toast.error(err.message || 'Failed to delete');
            throw err;
          }
        },
      });
    };
  });
}
