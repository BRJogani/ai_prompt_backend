import { api } from '../api.js';
import { drawer } from '../drawer.js';
import { modal } from '../modal.js';
import { toast } from '../toast.js';
import { escapeHtml } from '../utils.js';

const state = {
  categories: [],
  search: '',
  status: '',
  featured: '',
  viewMode: localStorage.getItem('categories_view_mode') || 'grid',
  gridCols: parseInt(localStorage.getItem('categories_grid_cols') || '6', 10),
  isReordering: false,
};

export async function renderCategories(container, options = {}) {
  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 20px;">
      <!-- Header -->
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="page-header-title">Categories</h1>
          <p style="font-size: 0.85rem; color: var(--text-secondary);">Organize prompt categories and showcase covers</p>
        </div>
        <div style="display: flex; gap: 10px;">
          <button class="btn btn-secondary" id="btn-refresh-categories">
            <i data-lucide="refresh-cw" style="width: 15px; height: 15px;"></i> Refresh
          </button>
          <button class="btn btn-primary" id="btn-create-category">
            <i data-lucide="plus" style="width: 16px; height: 16px;"></i> Add Category
          </button>
        </div>
      </div>

      <!-- Toolbar: Search, Filters, View Switcher -->
      <div class="card" style="padding: 12px 16px;">
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <div style="flex: 1; min-width: 210px; position: relative;">
            <i data-lucide="search" style="position: absolute; left: 11px; top: 50%; transform: translateY(-50%); width: 15px; height: 15px; color: var(--text-muted);"></i>
            <input type="text" id="cat-search-input" class="input-text" style="padding-left: 34px;" placeholder="Search categories..." value="${escapeHtml(state.search)}" />
          </div>

          <select id="cat-filter-status" class="input-select" style="width: auto; min-width: 130px;">
            <option value="" ${state.status === '' ? 'selected' : ''}>All Statuses</option>
            <option value="ACTIVE" ${state.status === 'ACTIVE' ? 'selected' : ''}>Active</option>
            <option value="INACTIVE" ${state.status === 'INACTIVE' ? 'selected' : ''}>Inactive</option>
          </select>

          <select id="cat-filter-featured" class="input-select" style="width: auto; min-width: 135px;">
            <option value="" ${state.featured === '' ? 'selected' : ''}>All Types</option>
            <option value="true" ${state.featured === 'true' ? 'selected' : ''}>Featured Only</option>
            <option value="false" ${state.featured === 'false' ? 'selected' : ''}>Standard Only</option>
          </select>

          <div style="display: inline-flex; align-items: center; gap: 8px; margin-left: auto;">
            <div id="cat-grid-cols-wrap" style="${state.viewMode === 'grid' ? 'display: inline-flex;' : 'display: none;'} align-items: center; gap: 6px;">
              <span style="font-size: 0.78rem; color: var(--text-muted);">Cols:</span>
              <select id="cat-grid-cols-select" class="input-select" style="padding: 4px 8px; font-size: 0.8rem; height: 32px; width: auto;">
                <option value="2" ${state.gridCols === 2 ? 'selected' : ''}>2</option>
                <option value="3" ${state.gridCols === 3 ? 'selected' : ''}>3</option>
                <option value="4" ${state.gridCols === 4 ? 'selected' : ''}>4</option>
                <option value="5" ${state.gridCols === 5 ? 'selected' : ''}>5</option>
                <option value="6" ${state.gridCols === 6 ? 'selected' : ''}>6</option>
              </select>
            </div>

            <div style="display: inline-flex; border: 1px solid var(--border-color); border-radius: var(--radius-md); overflow: hidden;">
              <button type="button" class="btn btn-sm ${state.viewMode === 'grid' ? 'btn-primary' : 'btn-secondary'}" id="btn-cat-view-grid" title="Grid View" style="border-radius: 0; padding: 6px 11px;">
                <i data-lucide="grid" style="width: 15px; height: 15px;"></i> Grid
              </button>
              <button type="button" class="btn btn-sm ${state.viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}" id="btn-cat-view-list" title="List View" style="border-radius: 0; padding: 6px 11px;">
                <i data-lucide="list" style="width: 15px; height: 15px;"></i> List
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Content Card (Grid & List) -->
      <div class="card" style="padding: 0; overflow: hidden;">
        <!-- Grid View (Default) -->
        <div id="categories-grid-container" class="prompts-grid" style="${state.viewMode === 'grid' ? 'display: grid;' : 'display: none;'} --prompts-grid-cols: ${state.gridCols};">
          <div style="text-align: center; padding: 48px; color: var(--text-muted); grid-column: 1 / -1;">Loading categories...</div>
        </div>

        <!-- List View -->
        <div class="table-responsive" id="categories-table-container" style="${state.viewMode === 'list' ? '' : 'display: none;'}">
          <table class="data-table" style="margin: 0;">
            <thead>
              <tr>
                <th style="width: 64px;">Order</th>
                <th style="width: 60px;">Image</th>
                <th>Category</th>
                <th>Featured</th>
                <th>Status</th>
                <th style="text-align: right; width: 190px;">Actions</th>
              </tr>
            </thead>
            <tbody id="categories-table-body">
              <tr><td colspan="6" style="text-align: center; padding: 40px; color: var(--text-muted);">Loading categories...</td></tr>
            </tbody>
          </table>
        </div>

        <div style="padding: 12px 18px; border-top: 1px solid var(--border-color); background: rgba(0,0,0,0.15); font-size: 0.82rem; color: var(--text-muted);" id="categories-count-label">
          Loading...
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  bindToolbarEvents(container);
  await fetchCategories(container);

  container.querySelector('#btn-refresh-categories')?.addEventListener('click', () => fetchCategories(container));
  container.querySelector('#btn-create-category')?.addEventListener('click', () => openCategoryDrawer(null, container));

  if (options.create) {
    openCategoryDrawer(null, container);
  }
}

function bindToolbarEvents(container) {
  container.querySelector('#cat-search-input')?.addEventListener('input', (e) => {
    state.search = e.target.value.trim().toLowerCase();
    renderCategoryViews(container);
  });

  container.querySelector('#cat-filter-status')?.addEventListener('change', (e) => {
    state.status = e.target.value;
    renderCategoryViews(container);
  });

  container.querySelector('#cat-filter-featured')?.addEventListener('change', (e) => {
    state.featured = e.target.value;
    renderCategoryViews(container);
  });

  const btnGrid = container.querySelector('#btn-cat-view-grid');
  const btnList = container.querySelector('#btn-cat-view-list');
  const gridWrap = container.querySelector('#categories-grid-container');
  const tableWrap = container.querySelector('#categories-table-container');
  const colsWrap = container.querySelector('#cat-grid-cols-wrap');

  container.querySelector('#cat-grid-cols-select')?.addEventListener('change', (e) => {
    state.gridCols = parseInt(e.target.value, 10) || 4;
    localStorage.setItem('categories_grid_cols', String(state.gridCols));
    if (gridWrap) gridWrap.style.setProperty('--prompts-grid-cols', String(state.gridCols));
  });

  btnGrid?.addEventListener('click', () => {
    if (state.viewMode === 'grid') return;
    state.viewMode = 'grid';
    localStorage.setItem('categories_view_mode', 'grid');
    btnGrid.className = 'btn btn-sm btn-primary';
    btnList.className = 'btn btn-sm btn-secondary';
    if (gridWrap) {
      gridWrap.style.display = 'grid';
      gridWrap.style.setProperty('--prompts-grid-cols', String(state.gridCols));
    }
    if (tableWrap) tableWrap.style.display = 'none';
    if (colsWrap) colsWrap.style.display = 'inline-flex';
  });

  btnList?.addEventListener('click', () => {
    if (state.viewMode === 'list') return;
    state.viewMode = 'list';
    localStorage.setItem('categories_view_mode', 'list');
    btnList.className = 'btn btn-sm btn-primary';
    btnGrid.className = 'btn btn-sm btn-secondary';
    if (gridWrap) gridWrap.style.display = 'none';
    if (tableWrap) tableWrap.style.display = '';
    if (colsWrap) colsWrap.style.display = 'none';
  });
}

async function fetchCategories(container) {
  try {
    const res = await api.getCategories();
    state.categories = res.data || [];
    renderCategoryViews(container);
  } catch (err) {
    toast.error('Failed to load categories');
  }
}

function getFilteredCategories() {
  return state.categories.filter((c) => {
    if (state.search) {
      const hay = `${c.name || ''} ${c.slug || ''} ${c.description || ''}`.toLowerCase();
      if (!hay.includes(state.search)) return false;
    }
    if (state.status && c.status !== state.status) return false;
    if (state.featured === 'true' && !c.isFeatured) return false;
    if (state.featured === 'false' && c.isFeatured) return false;
    return true;
  });
}

function isReorderEnabled() {
  return !state.search && !state.status && !state.featured;
}

function renderCategoryViews(container) {
  const gridContainer = container.querySelector('#categories-grid-container');
  const tbody = container.querySelector('#categories-table-body');
  const countLabel = container.querySelector('#categories-count-label');
  if (!gridContainer || !tbody) return;

  const filtered = getFilteredCategories();
  const canReorder = isReorderEnabled();

  if (countLabel) {
    const baseText = `${filtered.length} ${filtered.length === 1 ? 'category' : 'categories'}${filtered.length !== state.categories.length ? ` (of ${state.categories.length})` : ''}`;
    countLabel.innerHTML = canReorder
      ? `${baseText} &bull; <span style="color: var(--accent-cyan);">Drag cards/rows or use ◀ ▶ arrows to arrange order</span>`
      : `${baseText} &bull; <span style="color: #fbbf24;">Clear search/filters to arrange order</span>`;
  }

  if (!filtered.length) {
    const emptyMsg = state.categories.length ? 'No categories match your filters.' : 'No categories yet.';
    gridContainer.innerHTML = `<div style="text-align: center; padding: 48px; color: var(--text-muted); grid-column: 1 / -1;">${emptyMsg}</div>`;
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 48px; color: var(--text-muted);">${emptyMsg}</td></tr>`;
    return;
  }

  gridContainer.innerHTML = filtered.map((c, idx) => renderCategoryGridCardHtml(c, idx, filtered.length, canReorder)).join('');
  tbody.innerHTML = filtered.map((c, idx) => renderCategoryRowHtml(c, idx, filtered.length, canReorder)).join('');

  if (window.lucide) window.lucide.createIcons();
  bindCategoryItemEvents(container);
}

function renderCategoryGridCardHtml(c, idx, total, canReorder) {
  const imgUrl = c.coverImageUrl || c.iconUrl;
  const safeName = escapeHtml(c.name || '');
  const initial = escapeHtml((c.name || 'C')[0].toUpperCase());
  const isActive = c.status === 'ACTIVE';

  return `
    <div class="prompt-grid-item cat-reorder-card" draggable="${canReorder}" data-id="${c.id}" style="${canReorder ? 'cursor: grab;' : ''}">
      <div class="prompt-grid-thumb">
        ${
          imgUrl
            ? `<img src="${escapeHtml(imgUrl)}" class="cat-image-click" alt="${safeName}" data-full-url="${escapeHtml(imgUrl)}" data-title="${safeName}" style="cursor: pointer;" />`
            : `<div class="cat-avatar-initial" style="width: 100%; height: 100%; font-size: 2.2rem; border-radius: 0; border: none; background: linear-gradient(135deg, rgba(99, 102, 241, 0.22), rgba(6, 182, 212, 0.22)); color: #a5b4fc; display: flex; align-items: center; justify-content: center; font-weight: 800;">${initial}</div>`
        }
        <div style="position: absolute; top: 8px; left: 8px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px;">
          <span style="background: #f59e0b; color: #000; font-size: 0.7rem; font-weight: 800; padding: 2px 7px; border-radius: 6px;">#${idx + 1}</span>
          ${c.isFeatured ? `
            <span class="badge" style="background: rgba(168, 85, 247, 0.9); color: #fff; font-size: 0.68rem; padding: 2px 7px;">★ Featured</span>
          ` : ''}
        </div>
        <div style="position: absolute; top: 8px; right: 8px; background: rgba(10, 15, 29, 0.72); backdrop-filter: blur(6px); padding: 4px 6px; border-radius: 20px; display: flex; align-items: center;">
          <label class="switch switch-sm" title="${isActive ? 'Active (click to disable)' : 'Inactive (click to enable)'}">
            <input type="checkbox" class="cat-status-toggle" data-id="${c.id}" ${isActive ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>
      </div>

      <div class="prompt-grid-body">
        <div>
          <div style="font-weight: 700; font-size: 0.95rem; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${safeName}</div>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 3px;">
            <span style="font-size: 0.74rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">/${escapeHtml(c.slug)}</span>
            <span class="badge ${c.isFeatured ? 'badge-purple' : 'badge-neutral'}" style="font-size: 0.66rem; padding: 2px 6px; flex-shrink: 0;">
              ${c._count?.prompts !== undefined ? `${c._count.prompts} prompts` : (c.isFeatured ? 'Featured' : 'Standard')}
            </span>
          </div>
          ${c.description ? `<div style="font-size: 0.76rem; color: var(--text-secondary); margin-top: 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(c.description)}</div>` : ''}
        </div>

        <div class="prompt-grid-footer" style="flex-wrap: wrap; gap: 6px;">
          <div style="display: inline-flex; gap: 4px; align-items: center;">
            ${canReorder ? `
              <button class="btn-icon reorder-cat-btn" data-id="${c.id}" data-dir="prev" ${idx === 0 ? 'disabled' : ''} style="width: 26px; height: 26px; font-size: 0.72rem;" title="Move earlier">◀</button>
              <button class="btn-icon reorder-cat-btn" data-id="${c.id}" data-dir="next" ${idx === total - 1 ? 'disabled' : ''} style="width: 26px; height: 26px; font-size: 0.72rem;" title="Move later">▶</button>
            ` : ''}
          </div>
          <div style="display: inline-flex; gap: 6px; align-items: center; margin-left: auto;">
            <button class="btn-icon edit-cat-btn" data-id="${c.id}" title="Edit" style="width: 28px; height: 28px;">
              <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
            </button>
            <button class="btn-icon delete-cat-btn" data-id="${c.id}" title="Delete" style="width: 28px; height: 28px; color: #f87171; border-color: rgba(239, 68, 68, 0.35); background: rgba(239, 68, 68, 0.12);">
              <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCategoryRowHtml(c, idx, total, canReorder) {
  const imgUrl = c.coverImageUrl || c.iconUrl;
  const safeName = escapeHtml(c.name || '');
  const initial = escapeHtml((c.name || 'C')[0].toUpperCase());
  const isActive = c.status === 'ACTIVE';

  const imageHtml = imgUrl
    ? `<img src="${escapeHtml(imgUrl)}" class="category-table-img cat-image-click" alt="${safeName}" data-full-url="${escapeHtml(imgUrl)}" data-title="${safeName}" title="Click to view full image" />`
    : `<div class="cat-avatar-initial" style="width: 44px; height: 44px; aspect-ratio: 1/1; border-radius: 10px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.2), rgba(6, 182, 212, 0.2)); border: 1px solid rgba(99, 102, 241, 0.3); display: flex; align-items: center; justify-content: center; color: #818cf8; font-weight: 700; font-size: 1.05rem;">${initial}</div>`;

  return `
    <tr class="cat-reorder-row" draggable="${canReorder}" data-id="${c.id}" style="${canReorder ? 'cursor: grab;' : ''}">
      <td>
        <span style="background: rgba(245, 158, 11, 0.16); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35); font-size: 0.76rem; font-weight: 800; padding: 2px 8px; border-radius: 6px;">#${idx + 1}</span>
      </td>
      <td>${imageHtml}</td>
      <td>
        <div style="font-weight: 600; color: var(--text-primary); font-size: 0.94rem;">${safeName}</div>
        <div style="font-size: 0.75rem; color: var(--text-muted);">/${escapeHtml(c.slug)}</div>
      </td>
      <td>
        <span class="badge ${c.isFeatured ? 'badge-purple' : 'badge-secondary'}">
          ${c.isFeatured ? '★ Featured' : 'Standard'}
        </span>
      </td>
      <td>
        <label class="switch switch-sm" title="${isActive ? 'Active (click to disable)' : 'Inactive (click to enable)'}">
          <input type="checkbox" class="cat-status-toggle" data-id="${c.id}" ${isActive ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </td>
      <td style="text-align: right;">
        <div style="display: inline-flex; gap: 6px; align-items: center;">
          ${canReorder ? `
            <button class="btn-icon reorder-cat-btn" data-id="${c.id}" data-dir="prev" ${idx === 0 ? 'disabled' : ''} style="width: 26px; height: 26px;" title="Move up">▲</button>
            <button class="btn-icon reorder-cat-btn" data-id="${c.id}" data-dir="next" ${idx === total - 1 ? 'disabled' : ''} style="width: 26px; height: 26px;" title="Move down">▼</button>
          ` : ''}
          <button class="btn btn-secondary btn-sm edit-cat-btn" data-id="${c.id}" title="Edit">
            <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
          </button>
          <button class="btn btn-danger btn-sm delete-cat-btn" data-id="${c.id}" title="Delete">
            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
          </button>
        </div>
      </td>
    </tr>
  `;
}

function bindCategoryItemEvents(container) {
  container.querySelectorAll('.cat-status-toggle').forEach((toggle) => {
    toggle.onchange = async () => {
      const id = toggle.getAttribute('data-id');
      const isChecked = toggle.checked;
      const nextStatus = isChecked ? 'ACTIVE' : 'INACTIVE';
      try {
        await api.updateCategory(id, { status: nextStatus });
        toast.success(`Category set to ${nextStatus}`);

        const cat = state.categories.find((c) => c.id === id);
        if (cat) cat.status = nextStatus;

        container.querySelectorAll(`.cat-status-toggle[data-id="${id}"]`).forEach((el) => {
          el.checked = isChecked;
        });
      } catch (err) {
        container.querySelectorAll(`.cat-status-toggle[data-id="${id}"]`).forEach((el) => {
          el.checked = !isChecked;
        });
        toast.error(err.message || 'Failed to update status');
      }
    };
  });

  container.querySelectorAll('.cat-image-click').forEach((img) => {
    img.onclick = (e) => {
      e.stopPropagation();
      const url = img.getAttribute('data-full-url');
      const title = img.getAttribute('data-title') || 'Category Image';
      if (url) modal.imageLightbox(url, title, { isSquare: true });
    };
  });

  container.querySelectorAll('.edit-cat-btn').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute('data-id');
      const cat = state.categories.find((c) => c.id === id);
      if (cat) openCategoryDrawer(cat, container);
    };
  });

  container.querySelectorAll('.delete-cat-btn').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute('data-id');
      const cat = state.categories.find((c) => c.id === id);
      modal.confirm({
        title: 'Delete Category',
        message: `Delete "<strong>${escapeHtml(cat ? cat.name : '')}</strong>"? Prompts in this category must be reassigned first.`,
        confirmText: 'Delete Category',
        confirmType: 'danger',
        onConfirm: async () => {
          try {
            await api.deleteCategory(id);
            toast.success('Category deleted');
            await fetchCategories(container);
          } catch (err) {
            toast.error(err.message || 'Failed to delete category');
            throw err;
          }
        },
      });
    };
  });

  if (isReorderEnabled()) {
    const saveOrder = async (nextCategories) => {
      if (state.isReordering) return;
      const previous = [...state.categories];
      state.isReordering = true;
      state.categories = nextCategories;
      renderCategoryViews(container);

      try {
        await api.reorderCategories(nextCategories.map((c) => c.id));
        toast.success('Category order updated');
      } catch (err) {
        state.categories = previous;
        renderCategoryViews(container);
        toast.error(err.message || 'Failed to reorder categories');
      } finally {
        state.isReordering = false;
      }
    };

    container.querySelectorAll('.reorder-cat-btn').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-id');
        const dir = btn.getAttribute('data-dir');
        const currIdx = state.categories.findIndex((c) => c.id === id);
        const targetIdx = dir === 'prev' ? currIdx - 1 : currIdx + 1;
        if (currIdx === -1 || targetIdx < 0 || targetIdx >= state.categories.length) return;
        const nextList = [...state.categories];
        [nextList[currIdx], nextList[targetIdx]] = [nextList[targetIdx], nextList[currIdx]];
        await saveOrder(nextList);
      };
    });

    let dragSourceId = null;
    container.querySelectorAll('.cat-reorder-card, .cat-reorder-row').forEach((el) => {
      el.addEventListener('dragstart', (e) => {
        dragSourceId = el.getAttribute('data-id');
        el.style.opacity = '0.5';
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', dragSourceId || '');
        }
      });
      el.addEventListener('dragend', () => {
        el.style.opacity = '1';
        dragSourceId = null;
      });
      el.addEventListener('dragover', (e) => e.preventDefault());
      el.addEventListener('drop', async (e) => {
        e.preventDefault();
        const targetId = el.getAttribute('data-id');
        if (!dragSourceId || !targetId || dragSourceId === targetId) return;
        const from = state.categories.findIndex((c) => c.id === dragSourceId);
        const to = state.categories.findIndex((c) => c.id === targetId);
        if (from === -1 || to === -1) return;
        const nextList = [...state.categories];
        const [moved] = nextList.splice(from, 1);
        nextList.splice(to, 0, moved);
        await saveOrder(nextList);
      });
    });
  }
}

function openCategoryDrawer(cat, mainContainer) {
  const isEdit = !!cat;
  let queuedImageFile = null;
  let originalSelectedFile = null;
  let currentImageUrl = cat ? (cat.coverImageUrl || cat.iconUrl || '') : '';

  const bodyHtml = `
    <form id="cat-form" style="display: flex; flex-direction: column; gap: 18px;">
      <div class="form-group">
        <label class="form-label" style="display: flex; justify-content: space-between; align-items: center;">
          <span>Cover Image (1:1)</span>
          <span style="font-size: 0.74rem; color: var(--accent-cyan);">PNG, JPG, WebP</span>
        </label>
        <input type="file" id="drawer-cat-file-input" accept="image/png, image/jpeg, image/webp" style="display: none;" />
        <div id="drawer-cat-image-container"></div>
      </div>

      <div class="form-group">
        <label class="form-label" for="drawer-cat-name">Name *</label>
        <input type="text" id="drawer-cat-name" class="input-text" placeholder="e.g. Cinematic, Anime, 3D Art" value="${cat ? escapeHtml(cat.name) : ''}" required />
      </div>

      <div class="form-group">
        <label class="form-label" for="drawer-cat-desc">Description</label>
        <textarea id="drawer-cat-desc" class="input-textarea" rows="2" placeholder="Optional short note...">${cat ? escapeHtml(cat.description || '') : ''}</textarea>
      </div>

      <div class="form-group">
        <label class="form-label" for="drawer-cat-status">Status</label>
        <select id="drawer-cat-status" class="input-select">
          <option value="ACTIVE" ${!cat || cat.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option>
          <option value="INACTIVE" ${cat && cat.status === 'INACTIVE' ? 'selected' : ''}>INACTIVE</option>
        </select>
      </div>

      <label class="toggle-switch" style="align-items: center;">
        <div>
          <div style="font-size: 0.9rem; font-weight: 600; color: #fff;">Featured Category</div>
          <div style="font-size: 0.75rem; color: var(--text-secondary);">Highlight on home &amp; explore</div>
        </div>
        <label class="switch">
          <input type="checkbox" id="drawer-cat-featured" ${cat && cat.isFeatured ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </label>
    </form>
  `;

  drawer.open({
    title: isEdit ? 'Edit Category' : 'Add Category',
    bodyHtml,
    saveText: isEdit ? 'Save Changes' : 'Create Category',
    onSave: async () => {
      const name = document.getElementById('drawer-cat-name').value.trim();
      const description = document.getElementById('drawer-cat-desc').value.trim();
      const status = document.getElementById('drawer-cat-status').value;
      const isFeatured = document.getElementById('drawer-cat-featured').checked;

      if (!name) {
        toast.error('Category name is required');
        throw new Error('Name required');
      }

      let coverImageUrl = currentImageUrl;
      if (queuedImageFile) {
        try {
          const uploadRes = await api.uploadCategoryImage(cat ? cat.id : null, queuedImageFile);
          if (uploadRes.data) {
            coverImageUrl = uploadRes.data.coverImageUrl || uploadRes.data.secureUrl || uploadRes.data.thumbnailUrl;
          }
        } catch (uploadErr) {
          toast.error(uploadErr.message || 'Failed to upload category image');
          throw uploadErr;
        }
      }

      const payload = {
        name,
        description: description || null,
        status,
        isFeatured,
        coverImageUrl: coverImageUrl || null,
        iconUrl: coverImageUrl || null,
      };

      try {
        if (isEdit) {
          await api.updateCategory(cat.id, payload);
          toast.success('Category updated');
        } else {
          await api.createCategory(payload);
          toast.success('Category created');
        }
        fetchCategories(mainContainer);
      } catch (err) {
        toast.error(err.message || 'Failed to save category');
        throw err;
      }
    },
  });

  setTimeout(() => {
    const fileInput = document.getElementById('drawer-cat-file-input');
    const containerEl = document.getElementById('drawer-cat-image-container');
    if (!fileInput || !containerEl) return;

    async function handleFile(file) {
      if (!file.type.startsWith('image/')) {
        toast.error('Select a PNG, JPG, or WebP image');
        return;
      }
      const cropped = await openSquareCropModal(file);
      fileInput.value = '';
      if (!cropped) return;
      originalSelectedFile = file;
      queuedImageFile = cropped;
      renderUI();
    }

    function renderUI() {
      if (currentImageUrl || queuedImageFile) {
        const displayUrl = queuedImageFile ? URL.createObjectURL(queuedImageFile) : currentImageUrl;
        containerEl.innerHTML = `
          <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 14px; background: rgba(15, 23, 42, 0.6); border: 1px solid var(--border-subtle); border-radius: var(--radius-lg);">
            <div class="category-img-preview-card" id="drawer-cat-preview-card" title="Preview image">
              <img src="${escapeHtml(displayUrl)}" id="drawer-cat-preview-img" alt="Category Cover" />
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center;">
              ${originalSelectedFile ? `
                <button type="button" class="btn btn-secondary btn-sm" id="btn-crop-cat-image">
                  <i data-lucide="crop" style="width: 14px; height: 14px;"></i> Crop 1:1
                </button>
              ` : ''}
              <button type="button" class="btn btn-secondary btn-sm" id="btn-change-cat-image">
                <i data-lucide="upload" style="width: 14px; height: 14px;"></i> Change
              </button>
              <button type="button" class="btn btn-danger btn-sm" id="btn-remove-cat-image">
                <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i> Remove
              </button>
            </div>
          </div>
        `;
        if (window.lucide) window.lucide.createIcons();

        containerEl.querySelector('#drawer-cat-preview-card')?.addEventListener('click', () => {
          modal.imageLightbox(displayUrl, document.getElementById('drawer-cat-name')?.value || 'Category Image', { isSquare: true });
        });
        containerEl.querySelector('#btn-crop-cat-image')?.addEventListener('click', async () => {
          if (!originalSelectedFile) return;
          const cropped = await openSquareCropModal(originalSelectedFile);
          if (cropped) {
            queuedImageFile = cropped;
            renderUI();
          }
        });
        containerEl.querySelector('#btn-change-cat-image')?.addEventListener('click', () => fileInput.click());
        containerEl.querySelector('#btn-remove-cat-image')?.addEventListener('click', () => {
          queuedImageFile = null;
          originalSelectedFile = null;
          currentImageUrl = '';
          fileInput.value = '';
          renderUI();
        });
      } else {
        containerEl.innerHTML = `
          <div id="drawer-cat-dropzone" class="media-dropzone" style="padding: 20px 14px; cursor: pointer; text-align: center;">
            <div class="media-dropzone-icon" style="width: 40px; height: 40px; margin: 0 auto 8px auto;">
              <i data-lucide="image-plus" style="width: 20px; height: 20px; color: var(--accent-cyan);"></i>
            </div>
            <div style="font-size: 0.85rem; font-weight: 600; color: var(--text-primary);">Click or drop 1:1 cover image</div>
          </div>
        `;
        if (window.lucide) window.lucide.createIcons();

        const dropzone = containerEl.querySelector('#drawer-cat-dropzone');
        dropzone?.addEventListener('click', () => fileInput.click());
        dropzone?.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
        dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
        dropzone?.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
          if (e.dataTransfer.files?.length) handleFile(e.dataTransfer.files[0]);
        });
      }
    }

    fileInput.addEventListener('change', (e) => {
      if (e.target.files?.length) handleFile(e.target.files[0]);
    });

    renderUI();
  }, 50);
}

/**
 * Interactive 1:1 square crop modal backed by HTML5 Canvas.
 * Returns a cropped 512x512 File, or null if cancelled.
 */
function openSquareCropModal(file) {
  return new Promise((resolve) => {
    const VIEW = 300;
    const OUTPUT = 512;
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      toast.error('Failed to load selected image');
      resolve(null);
    };

    img.onload = () => {
      const baseScale = Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight);
      let zoom = 1;
      let offsetX = 0;
      let offsetY = 0;
      let dragging = false;
      let lastX = 0;
      let lastY = 0;

      const clampOffsets = () => {
        const drawW = img.naturalWidth * baseScale * zoom;
        const drawH = img.naturalHeight * baseScale * zoom;
        const maxPanX = Math.max(0, (drawW - VIEW) / 2);
        const maxPanY = Math.max(0, (drawH - VIEW) / 2);
        offsetX = Math.min(maxPanX, Math.max(-maxPanX, offsetX));
        offsetY = Math.min(maxPanY, Math.max(-maxPanY, offsetY));
      };

      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.style.zIndex = '140';
      backdrop.innerHTML = `
        <div class="modal-dialog" style="max-width: 400px;">
          <div class="modal-header" style="padding: 16px 20px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <i data-lucide="crop" style="width: 18px; height: 18px; color: var(--accent-cyan);"></i>
              <h3 class="modal-title" style="font-size: 1rem;">Crop Category Image (1:1)</h3>
            </div>
            <button type="button" class="btn-icon" id="crop-close-btn" aria-label="Close">
              <i data-lucide="x" style="width: 16px; height: 16px;"></i>
            </button>
          </div>
          <div class="modal-body" style="padding: 18px 20px; display: flex; flex-direction: column; align-items: center; gap: 14px;">
            <div style="position: relative; width: ${VIEW}px; height: ${VIEW}px; border-radius: 14px; overflow: hidden; border: 2px solid rgba(99, 102, 241, 0.55); box-shadow: 0 10px 28px rgba(0,0,0,0.5); background: #090d16; touch-action: none;">
              <canvas id="square-crop-canvas" width="${VIEW}" height="${VIEW}" style="display: block; cursor: grab;"></canvas>
              <span style="position: absolute; bottom: 8px; right: 8px; background: rgba(0,0,0,0.72); color: #38bdf8; font-size: 0.7rem; font-weight: 700; padding: 2px 7px; border-radius: 6px; pointer-events: none;">1:1</span>
            </div>

            <div style="width: ${VIEW}px; display: flex; align-items: center; gap: 10px;">
              <i data-lucide="zoom-out" style="width: 15px; height: 15px; color: var(--text-muted);"></i>
              <input type="range" id="crop-zoom-range" min="1" max="3" step="0.01" value="1" style="flex: 1; accent-color: #6366f1; cursor: pointer;" />
              <i data-lucide="zoom-in" style="width: 15px; height: 15px; color: var(--text-muted);"></i>
              <button type="button" class="btn btn-secondary btn-sm" id="crop-reset-btn" style="padding: 4px 8px; font-size: 0.74rem;">Reset</button>
            </div>
            <div style="font-size: 0.75rem; color: var(--text-muted);">Drag to position &bull; Scroll or slide to zoom</div>
          </div>
          <div class="modal-footer" style="padding: 14px 20px; display: flex; justify-content: flex-end; gap: 10px;">
            <button type="button" class="btn btn-secondary btn-sm" id="crop-cancel-btn">Cancel</button>
            <button type="button" class="btn btn-primary btn-sm" id="crop-apply-btn">
              <i data-lucide="check" style="width: 14px; height: 14px;"></i> Apply 1:1 Crop
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(backdrop);
      if (window.lucide) window.lucide.createIcons();
      requestAnimationFrame(() => backdrop.classList.add('open'));

      const canvas = backdrop.querySelector('#square-crop-canvas');
      const ctx = canvas.getContext('2d');
      const zoomRange = backdrop.querySelector('#crop-zoom-range');

      const draw = () => {
        clampOffsets();
        const drawW = img.naturalWidth * baseScale * zoom;
        const drawH = img.naturalHeight * baseScale * zoom;
        const dx = VIEW / 2 + offsetX - drawW / 2;
        const dy = VIEW / 2 + offsetY - drawH / 2;

        ctx.clearRect(0, 0, VIEW, VIEW);
        ctx.drawImage(img, dx, dy, drawW, drawH);

        // Rule-of-thirds overlay guides
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        [VIEW / 3, (VIEW * 2) / 3].forEach((pos) => {
          ctx.beginPath();
          ctx.moveTo(pos, 0);
          ctx.lineTo(pos, VIEW);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(0, pos);
          ctx.lineTo(VIEW, pos);
          ctx.stroke();
        });
        ctx.restore();
      };

      draw();

      const cleanup = (result) => {
        URL.revokeObjectURL(objectUrl);
        backdrop.classList.remove('open');
        setTimeout(() => backdrop.remove(), 200);
        resolve(result);
      };

      canvas.addEventListener('pointerdown', (e) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        canvas.style.cursor = 'grabbing';
        canvas.setPointerCapture(e.pointerId);
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        offsetX += e.clientX - lastX;
        offsetY += e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        draw();
      });

      const endDrag = () => {
        dragging = false;
        canvas.style.cursor = 'grab';
      };
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);

      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.08 : -0.08;
        zoom = Math.min(3, Math.max(1, zoom + delta));
        zoomRange.value = zoom.toFixed(2);
        draw();
      }, { passive: false });

      zoomRange.addEventListener('input', () => {
        zoom = parseFloat(zoomRange.value) || 1;
        draw();
      });

      backdrop.querySelector('#crop-reset-btn')?.addEventListener('click', () => {
        zoom = 1;
        offsetX = 0;
        offsetY = 0;
        zoomRange.value = '1';
        draw();
      });

      backdrop.querySelector('#crop-close-btn')?.addEventListener('click', () => cleanup(null));
      backdrop.querySelector('#crop-cancel-btn')?.addEventListener('click', () => cleanup(null));
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) cleanup(null);
      });

      backdrop.querySelector('#crop-apply-btn')?.addEventListener('click', () => {
        clampOffsets();
        const outCanvas = document.createElement('canvas');
        outCanvas.width = OUTPUT;
        outCanvas.height = OUTPUT;
        const outCtx = outCanvas.getContext('2d');
        const ratio = OUTPUT / VIEW;
        const drawW = img.naturalWidth * baseScale * zoom * ratio;
        const drawH = img.naturalHeight * baseScale * zoom * ratio;
        const dx = (VIEW / 2 + offsetX) * ratio - drawW / 2;
        const dy = (VIEW / 2 + offsetY) * ratio - drawH / 2;

        outCtx.drawImage(img, dx, dy, drawW, drawH);

        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const ext = mime === 'image/png' ? '.png' : '.jpg';
        const baseName = (file.name || 'category').replace(/\.[^.]+$/, '');

        outCanvas.toBlob(
          (blob) => {
            if (!blob) {
              toast.error('Failed to crop image');
              cleanup(null);
              return;
            }
            const croppedFile = new File([blob], `${baseName}_1x1${ext}`, { type: mime });
            cleanup(croppedFile);
          },
          mime,
          0.92
        );
      });
    };

    img.src = objectUrl;
  });
}
