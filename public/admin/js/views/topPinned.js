import { api, authState } from '../api.js';
import { modal } from '../modal.js';
import { toast } from '../toast.js';
import { escapeHtml } from '../utils.js';

let state = {
  pinnedPrompts: [],
  pinnedIds: [],
  categories: [],
  gridCols: parseInt(localStorage.getItem('top_pinned_grid_cols') || '6', 10),
};

function canManage() {
  const role = authState.admin?.role || '';
  return role === 'SUPER_ADMIN' || role === 'CONTENT_ADMIN';
}

function formatLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToDateStr(baseDateStr, days) {
  const [y, m, d] = (baseDateStr || formatLocalDateStr()).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return formatLocalDateStr(dt);
}

function buildDateRangePayload(startDateStr, endDateStr) {
  const startDate = startDateStr && startDateStr.trim() ? startDateStr.trim() : null;
  const endDate = endDateStr && endDateStr.trim() ? endDateStr.trim() : null;

  let startAt = null;
  if (startDate) {
    const [y, m, d] = startDate.split('-').map(Number);
    startAt = new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
  }

  let endAt = null;
  if (endDate) {
    const [y, m, d] = endDate.split('-').map(Number);
    endAt = new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
  }

  return { startDate, endDate, startAt, endAt };
}

function formatScheduleBadge(pinSchedule) {
  if (!pinSchedule || (!pinSchedule.startDate && !pinSchedule.endDate)) {
    return { label: '∞ Permanent', bg: 'rgba(15, 23, 42, 0.8)', color: '#cbd5e1' };
  }
  if (pinSchedule.scheduleStatus === 'SCHEDULED') {
    const range = pinSchedule.endDate ? `${pinSchedule.startDate} → ${pinSchedule.endDate}` : `Starts ${pinSchedule.startDate}`;
    return { label: `📅 ${range}`, bg: 'rgba(14, 116, 144, 0.92)', color: '#e0f2fe' };
  }
  if (pinSchedule.endDate) {
    return { label: `⏳ Ends ${pinSchedule.endDate}`, bg: 'rgba(180, 83, 9, 0.92)', color: '#fef3c7' };
  }
  return { label: `📌 From ${pinSchedule.startDate}`, bg: 'rgba(15, 23, 42, 0.85)', color: '#cbd5e1' };
}

function renderScheduleFieldsHtml(prefix, startDate = '', endDate = '') {
  const todayStr = formatLocalDateStr();
  return `
    <div style="display: flex; flex-direction: column; gap: 14px; background: rgba(15, 23, 42, 0.72); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 14px;">
      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start;">
        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" for="${prefix}-start-date" style="display: flex; align-items: center; justify-content: space-between; font-size: 0.78rem; margin-bottom: 6px; white-space: nowrap;">
            <span>Start Date</span>
            <span style="color: var(--text-muted); font-weight: 400; font-size: 0.7rem;">Optional</span>
          </label>
          <input type="date" id="${prefix}-start-date" class="input-text" value="${escapeHtml(startDate || '')}" min="${todayStr}" style="width: 100%; height: 38px; padding: 0 12px; font-size: 0.84rem; color-scheme: dark; border-radius: 8px;" />
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" for="${prefix}-end-date" style="display: flex; align-items: center; justify-content: space-between; font-size: 0.78rem; margin-bottom: 6px; white-space: nowrap;">
            <span>End Date</span>
            <span style="color: var(--text-muted); font-weight: 400; font-size: 0.7rem;">Auto-unpins after</span>
          </label>
          <input type="date" id="${prefix}-end-date" class="input-text" value="${escapeHtml(endDate || '')}" min="${todayStr}" style="width: 100%; height: 38px; padding: 0 12px; font-size: 0.84rem; color-scheme: dark; border-radius: 8px;" />
        </div>
      </div>

      <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
        <span style="font-size: 0.74rem; color: var(--text-muted); margin-right: 2px;">Quick End:</span>
        <button type="button" class="btn btn-secondary btn-sm ${prefix}-preset-btn" data-days="none" style="padding: 4px 10px; font-size: 0.74rem; border-radius: 999px;">No Expiry</button>
        <button type="button" class="btn btn-secondary btn-sm ${prefix}-preset-btn" data-days="0" style="padding: 4px 10px; font-size: 0.74rem; border-radius: 999px;">Today</button>
        <button type="button" class="btn btn-secondary btn-sm ${prefix}-preset-btn" data-days="3" style="padding: 4px 10px; font-size: 0.74rem; border-radius: 999px;">+3 Days</button>
        <button type="button" class="btn btn-secondary btn-sm ${prefix}-preset-btn" data-days="7" style="padding: 4px 10px; font-size: 0.74rem; border-radius: 999px;">+7 Days</button>
        <button type="button" class="btn btn-secondary btn-sm ${prefix}-preset-btn" data-days="30" style="padding: 4px 10px; font-size: 0.74rem; border-radius: 999px;">+30 Days</button>
      </div>

      <div id="${prefix}-schedule-preview" style="font-size: 0.77rem; padding: 8px 10px; border-radius: 8px; background: rgba(99, 102, 241, 0.1); border: 1px solid rgba(99, 102, 241, 0.22); color: #cbd5e1; line-height: 1.4;"></div>
    </div>
  `;
}

function updateSchedulePreview(root, prefix) {
  const startVal = root.querySelector(`#${prefix}-start-date`)?.value || '';
  const endVal = root.querySelector(`#${prefix}-end-date`)?.value || '';
  const preview = root.querySelector(`#${prefix}-schedule-preview`);
  if (!preview) return;

  if (startVal && endVal && endVal < startVal) {
    preview.style.background = 'rgba(239, 68, 68, 0.12)';
    preview.style.borderColor = 'rgba(239, 68, 68, 0.35)';
    preview.style.color = '#fca5a5';
    preview.textContent = '⚠️ End Date must be on or after Start Date.';
    return;
  }

  const todayStr = formatLocalDateStr();
  const isFutureStart = startVal && startVal > todayStr;
  preview.style.background = isFutureStart ? 'rgba(6, 182, 212, 0.1)' : 'rgba(99, 102, 241, 0.1)';
  preview.style.borderColor = isFutureStart ? 'rgba(6, 182, 212, 0.28)' : 'rgba(99, 102, 241, 0.22)';
  preview.style.color = '#cbd5e1';

  const startText = isFutureStart ? `Starts on ${startVal}` : 'Active immediately';
  const endText = endVal ? `auto-unpins after ${endVal}` : 'stays pinned until manually unpinned';
  const icon = isFutureStart ? '📅' : endVal ? '⏳' : '∞';
  preview.textContent = `${icon} ${startText} · ${endText}.`;
}

function wireSchedulePresetHandlers(root, prefix) {
  const startInput = root.querySelector(`#${prefix}-start-date`);
  const endInput = root.querySelector(`#${prefix}-end-date`);

  const sync = () => updateSchedulePreview(root, prefix);
  startInput?.addEventListener('change', () => {
    if (endInput && startInput.value) {
      endInput.min = startInput.value;
      if (endInput.value && endInput.value < startInput.value) endInput.value = startInput.value;
    } else if (endInput) {
      endInput.min = formatLocalDateStr();
    }
    sync();
  });
  endInput?.addEventListener('change', sync);

  root.querySelectorAll(`.${prefix}-preset-btn`).forEach((btn) => {
    btn.addEventListener('click', () => {
      const daysAttr = btn.getAttribute('data-days');
      if (daysAttr === 'none') {
        if (endInput) endInput.value = '';
        sync();
        return;
      }
      const days = parseInt(daysAttr, 10);
      const base = startInput?.value && startInput.value > formatLocalDateStr()
        ? startInput.value
        : formatLocalDateStr();
      if (endInput) endInput.value = addDaysToDateStr(base, days);
      sync();
    });
  });

  sync();
}

function getUncroppedImageUrl(m) {
  if (!m) return 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800';
  if (typeof m === 'string') return m.replace(/\/c_thumb,g_auto[^\/]*\//, '/c_limit,w_1600/');
  const url = m.mediaUrl || m.secureUrl || m.thumbnailUrl || '';
  return url ? url.replace(/\/c_thumb,g_auto[^\/]*\//, '/c_limit,w_1600/') : 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800';
}

export async function renderTopPinned(container, router) {
  const allowed = canManage();

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 20px;">
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="page-header-title" style="display: flex; align-items: center; gap: 10px;">
            <i data-lucide="pin" style="color: #fbbf24; width: 22px; height: 22px;"></i>
            Top Pinned Showcase
          </h1>
          <p style="font-size: 0.85rem; color: var(--text-secondary);">Prompts shown first in exact #1, #2, #3 order before the shuffled feed</p>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <div style="display: inline-flex; align-items: center; gap: 6px;">
            <span style="font-size: 0.78rem; color: var(--text-muted);">Cols:</span>
            <select id="pinned-grid-cols-select" class="input-select" style="padding: 4px 8px; font-size: 0.8rem; height: 34px; width: auto;">
              ${[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option value="${n}" ${state.gridCols === n ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </div>
          <button class="btn btn-secondary" id="btn-refresh-pinned">
            <i data-lucide="refresh-cw" style="width: 15px; height: 15px;"></i> Refresh
          </button>
          ${allowed ? `
            <button class="btn btn-primary" id="btn-open-pin-picker" style="background: linear-gradient(135deg, #f59e0b, #d97706); border: none;">
              <i data-lucide="plus-circle" style="width: 16px; height: 16px;"></i> Pin Prompt
            </button>
          ` : ''}
        </div>
      </div>

      <div class="card" style="padding: 16px;">
        <div id="top-pinned-grid" style="min-height: 200px;">
          <div style="text-align: center; padding: 40px; color: var(--text-muted);">Loading pinned prompts...</div>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  container.querySelector('#pinned-grid-cols-select')?.addEventListener('change', (e) => {
    state.gridCols = parseInt(e.target.value, 10) || 6;
    localStorage.setItem('top_pinned_grid_cols', String(state.gridCols));
    container.querySelector('.pinned-showcase-grid')?.style.setProperty('--pinned-grid-cols', String(state.gridCols));
  });

  container.querySelector('#btn-refresh-pinned')?.addEventListener('click', () => loadPinnedData(container, router));
  container.querySelector('#btn-open-pin-picker')?.addEventListener('click', () => openPinPickerModal(container, router));

  const catRes = await api.getCategories().catch(() => ({ data: [] }));
  state.categories = catRes.data || [];

  await loadPinnedData(container, router);
}

async function loadPinnedData(container, router) {
  const grid = container.querySelector('#top-pinned-grid');
  if (!grid) return;

  try {
    const res = await api.getTopPinnedPrompts();
    state.pinnedPrompts = res.data?.items || [];
    state.pinnedIds = res.data?.pinnedIds || [];
    const allowed = canManage();

    if (!state.pinnedPrompts.length) {
      grid.innerHTML = `
        <div style="text-align: center; padding: 54px 20px; color: var(--text-muted);">
          <i data-lucide="pin" style="width: 36px; height: 36px; color: #f59e0b; margin-bottom: 10px;"></i>
          <div style="font-size: 1rem; font-weight: 600; color: #fff; margin-bottom: 6px;">No Pinned Prompts Yet</div>
          <p style="font-size: 0.84rem; margin-bottom: 16px;">Pin prompts to showcase them first at the top of the app feed.</p>
          ${allowed ? `
            <button class="btn btn-primary btn-sm" id="btn-empty-pin-picker" style="background: linear-gradient(135deg, #f59e0b, #d97706); border: none;">
              <i data-lucide="plus-circle" style="width: 14px; height: 14px;"></i> Select Prompt to Pin
            </button>
          ` : ''}
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      grid.querySelector('#btn-empty-pin-picker')?.addEventListener('click', () => openPinPickerModal(container, router));
      return;
    }

    grid.innerHTML = `
      <div class="pinned-showcase-grid" style="--pinned-grid-cols: ${state.gridCols};">
        ${state.pinnedPrompts.map((p, idx) => {
          const thumbUrl = p.media && p.media.length ? getUncroppedImageUrl(p.media[0]) : 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400';
          const catName = escapeHtml(
            Array.isArray(p.categories) && p.categories.length
              ? p.categories.map((c) => c.name).filter(Boolean).join(', ')
              : (p.category ? p.category.name : 'Uncategorized')
          );
          const badge = formatScheduleBadge(p.pinSchedule);
          const isScheduled = p.pinSchedule?.scheduleStatus === 'SCHEDULED';
          return `
            <div class="prompt-grid-item pinned-reorder-card" draggable="${allowed}" data-id="${p.id}" style="border-color: ${isScheduled ? 'rgba(56, 189, 248, 0.55)' : 'rgba(245, 158, 11, 0.45)'}; ${allowed ? 'cursor: grab;' : ''}">
              <div class="prompt-grid-thumb">
                <img src="${escapeHtml(thumbUrl)}" class="pinned-thumb-click" data-full-url="${escapeHtml(thumbUrl)}" data-title="${catName}" style="cursor: pointer;" />
                <div style="position: absolute; top: 8px; left: 8px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; max-width: calc(100% - 44px);">
                  <div style="display: inline-flex; align-items: center; gap: 4px;">
                    <span style="background: #f59e0b; color: #000; font-size: 0.72rem; font-weight: 800; padding: 2px 7px; border-radius: 6px;">
                      #${idx + 1}
                    </span>
                    ${p.isPremium ? `
                      <span title="Premium Prompt" style="display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 5px; border: 1px solid rgba(251, 191, 36, 0.55); background: rgba(15, 23, 42, 0.85); color: #fbbf24;">
                        <i data-lucide="star" style="width: 12px; height: 12px; fill: #fbbf24; color: #fbbf24;"></i>
                      </span>
                    ` : ''}
                  </div>
                  <div style="background: ${badge.bg}; color: ${badge.color}; font-size: 0.66rem; font-weight: 600; padding: 2px 6px; border-radius: 5px; backdrop-filter: blur(6px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;">
                    ${escapeHtml(badge.label)}
                  </div>
                </div>
                <div class="prompt-overlay-stats">
                  📋 ${p.copyCount ?? 0} &bull; 👁️ ${p.viewCount ?? 0}
                </div>
                ${allowed ? `
                  <button class="unpin-card-btn" data-id="${p.id}" title="Unpin" style="position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.75); color: #ef4444; border: none; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; cursor: pointer;">
                    <i data-lucide="x" style="width: 14px; height: 14px;"></i>
                  </button>
                ` : ''}
              </div>
              <div style="padding: 9px 10px; display: flex; flex-direction: column; gap: 7px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0;">
                  <span style="font-size: 0.76rem; color: var(--accent-cyan); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${catName}">${catName}</span>
                </div>
                <div style="border-top: 1px solid rgba(255, 255, 255, 0.06); padding-top: 7px; display: flex; align-items: center; justify-content: flex-end; gap: 4px;">
                  ${allowed ? `
                    <button class="btn-icon reorder-pin-btn" data-id="${p.id}" data-dir="left" ${idx === 0 ? 'disabled' : ''} style="width: 24px; height: 24px;" title="Move earlier">◀</button>
                    <button class="btn-icon reorder-pin-btn" data-id="${p.id}" data-dir="right" ${idx === state.pinnedPrompts.length - 1 ? 'disabled' : ''} style="width: 24px; height: 24px;" title="Move later">▶</button>
                    <button class="btn-icon schedule-pin-btn" data-id="${p.id}" title="Set Start / End Date" style="width: 26px; height: 26px;">
                      <i data-lucide="calendar-clock" style="width: 13px; height: 13px;"></i>
                    </button>
                  ` : ''}
                  <button class="btn-icon edit-pinned-btn" data-id="${p.id}" title="Edit Prompt" style="width: 26px; height: 26px;">
                    <i data-lucide="edit-3" style="width: 13px; height: 13px;"></i>
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    grid.querySelectorAll('.pinned-thumb-click').forEach((img) => {
      img.addEventListener('click', (e) => {
        e.stopPropagation();
        modal.imageLightbox(img.getAttribute('data-full-url'), img.getAttribute('data-title') || 'Prompt Preview');
      });
    });

    grid.querySelectorAll('.edit-pinned-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        router.navigate('prompt-editor', { id: btn.getAttribute('data-id'), returnTo: 'top-pinned' });
      });
    });

    if (allowed) {
      const saveNewOrder = async (newIds) => {
        try {
          await api.reorderTopPinnedPrompts(newIds);
          await loadPinnedData(container, router);
        } catch (err) {
          toast.error(err.message || 'Failed to reorder');
        }
      };

      grid.querySelectorAll('.schedule-pin-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const promptObj = state.pinnedPrompts.find((p) => p.id === btn.getAttribute('data-id'));
          if (promptObj) openPinScheduleModal(promptObj, container, router);
        });
      });

      grid.querySelectorAll('.unpin-card-btn').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          try {
            await api.toggleTopPinnedPrompt(btn.getAttribute('data-id'));
            toast.success('Prompt unpinned');
            await loadPinnedData(container, router);
          } catch (err) {
            toast.error(err.message || 'Failed to unpin');
          }
        });
      });

      grid.querySelectorAll('.reorder-pin-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const currIdx = state.pinnedIds.indexOf(btn.getAttribute('data-id'));
          const targetIdx = btn.getAttribute('data-dir') === 'left' ? currIdx - 1 : currIdx + 1;
          if (currIdx === -1 || targetIdx < 0 || targetIdx >= state.pinnedIds.length) return;
          const newIds = [...state.pinnedIds];
          [newIds[currIdx], newIds[targetIdx]] = [newIds[targetIdx], newIds[currIdx]];
          await saveNewOrder(newIds);
        });
      });

      let dragSourceId = null;
      grid.querySelectorAll('.pinned-reorder-card').forEach((card) => {
        card.addEventListener('dragstart', () => {
          dragSourceId = card.getAttribute('data-id');
          card.style.opacity = '0.5';
        });
        card.addEventListener('dragend', () => {
          card.style.opacity = '1';
          dragSourceId = null;
        });
        card.addEventListener('dragover', (e) => e.preventDefault());
        card.addEventListener('drop', async (e) => {
          e.preventDefault();
          const targetId = card.getAttribute('data-id');
          if (!dragSourceId || !targetId || dragSourceId === targetId) return;
          const from = state.pinnedIds.indexOf(dragSourceId);
          const to = state.pinnedIds.indexOf(targetId);
          if (from === -1 || to === -1) return;
          const newIds = [...state.pinnedIds];
          const [moved] = newIds.splice(from, 1);
          newIds.splice(to, 0, moved);
          await saveNewOrder(newIds);
        });
      });
    }
  } catch {
    grid.innerHTML = `<div style="color: #fb7185; padding: 24px; text-align: center;">Failed to load pinned showcase</div>`;
  }
}

export function openPinPromptDialog(promptObj, {
  title = 'Pin Schedule',
  confirmText = 'Save Schedule',
  pinRank = -1,
  onSave,
} = {}) {
  document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());

  const currentStart = promptObj?.pinSchedule?.startDate || '';
  const currentEnd = promptObj?.pinSchedule?.endDate || '';
  const thumbUrl = promptObj?.media && promptObj.media.length
    ? getUncroppedImageUrl(promptObj.media[0])
    : 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=200';
  const catNames = Array.isArray(promptObj?.categories) && promptObj.categories.length
    ? promptObj.categories.map((c) => c.name).filter(Boolean).join(', ')
    : (promptObj?.category ? promptObj.category.name : 'Uncategorized');

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog" style="max-width: 540px; width: 92vw;">
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <i data-lucide="calendar-clock" style="color: #f59e0b; width: 18px; height: 18px;"></i>
          <h3 class="modal-title">${escapeHtml(title)}</h3>
        </div>
        <button type="button" class="btn-icon modal-close-btn" id="sched-close-btn" aria-label="Close">
          <i data-lucide="x" style="width: 18px; height: 18px;"></i>
        </button>
      </div>
      <div class="modal-body" style="display: flex; flex-direction: column; gap: 14px;">
        <div style="display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 10px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.07);">
          <img src="${escapeHtml(thumbUrl)}" style="width: 44px; height: 44px; border-radius: 8px; object-fit: cover; flex-shrink: 0;" />
          <div style="min-width: 0; flex: 1;">
            <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 2px;">
              ${pinRank > 0 ? `<span style="background: #f59e0b; color: #000; font-size: 0.68rem; font-weight: 800; padding: 1px 6px; border-radius: 4px;">#${pinRank}</span>` : ''}
              <span style="font-size: 0.84rem; font-weight: 600; color: var(--accent-cyan); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(catNames)}</span>
            </div>
            <div style="font-size: 0.74rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml((promptObj?.promptText || '').slice(0, 72) || 'Prompt item')}
            </div>
          </div>
        </div>

        ${renderScheduleFieldsHtml('sched', currentStart, currentEnd)}
      </div>
      <div class="modal-footer" style="justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <button type="button" class="btn btn-secondary btn-sm" id="sched-clear-both-btn" style="font-size: 0.78rem;">Reset to Permanent</button>
        <div style="display: flex; align-items: center; gap: 8px; margin-left: auto;">
          <button type="button" class="btn btn-secondary" id="sched-cancel-btn">Cancel</button>
          <button type="button" class="btn btn-primary" id="sched-save-btn">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);
  if (window.lucide) window.lucide.createIcons();
  requestAnimationFrame(() => backdrop.classList.add('open'));
  wireSchedulePresetHandlers(backdrop, 'sched');

  const close = () => {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 200);
  };
  backdrop.querySelector('#sched-close-btn')?.addEventListener('click', close);
  backdrop.querySelector('#sched-cancel-btn')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  backdrop.querySelector('#sched-clear-both-btn')?.addEventListener('click', () => {
    backdrop.querySelector('#sched-start-date').value = '';
    backdrop.querySelector('#sched-end-date').value = '';
    backdrop.querySelector('#sched-end-date').min = formatLocalDateStr();
    updateSchedulePreview(backdrop, 'sched');
  });

  const saveBtn = backdrop.querySelector('#sched-save-btn');
  saveBtn?.addEventListener('click', async () => {
    const startVal = backdrop.querySelector('#sched-start-date')?.value || '';
    const endVal = backdrop.querySelector('#sched-end-date')?.value || '';
    if (startVal && endVal && endVal < startVal) {
      toast.error('End date must be on or after start date');
      return;
    }
    const payload = buildDateRangePayload(startVal, endVal);
    saveBtn.disabled = true;
    try {
      if (typeof onSave === 'function') {
        await onSave(payload);
      }
      close();
    } catch (err) {
      toast.error(err.message || 'Failed to save schedule');
    } finally {
      saveBtn.disabled = false;
    }
  });
}

function openPinScheduleModal(promptObj, container, router) {
  const rankIdx = state.pinnedIds.indexOf(promptObj.id);
  openPinPromptDialog(promptObj, {
    title: 'Pin Schedule',
    confirmText: 'Save Schedule',
    pinRank: rankIdx !== -1 ? rankIdx + 1 : 0,
    onSave: async (payload) => {
      await api.updateTopPinnedSchedule(promptObj.id, payload);
      toast.success(payload.endDate ? `Scheduled until ${payload.endDate}` : 'Set to permanent pin');
      await loadPinnedData(container, router);
    },
  });
}

async function openPinPickerModal(container, router) {
  document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog" style="max-width: 820px; width: 92vw;">
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <i data-lucide="pin" style="color: #f59e0b; width: 18px; height: 18px;"></i>
          <h3 class="modal-title">Pin Published Prompts</h3>
        </div>
        <button type="button" class="btn-icon modal-close-btn" id="picker-close-btn" aria-label="Close">
          <i data-lucide="x" style="width: 18px; height: 18px;"></i>
        </button>
      </div>
      <div class="modal-body" style="display: flex; flex-direction: column; gap: 14px; max-height: 70vh; overflow-y: auto;">
        ${renderScheduleFieldsHtml('picker')}
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
          <select id="picker-category-filter" class="input-select" style="width: auto; min-width: 220px;">
            <option value="">All Categories</option>
            ${state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
          </select>
          <span style="font-size: 0.8rem; color: var(--text-muted);">Set optional dates above, then click a card to pin/unpin</span>
        </div>
        <div id="picker-grid-container" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(145px, 1fr)); gap: 12px;">
          <div style="text-align: center; padding: 30px; color: var(--text-muted); grid-column: 1 / -1;">Loading...</div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-primary" id="picker-done-btn">Done</button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);
  if (window.lucide) window.lucide.createIcons();
  requestAnimationFrame(() => backdrop.classList.add('open'));
  wireSchedulePresetHandlers(backdrop, 'picker');

  const close = () => {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 200);
  };
  backdrop.querySelector('#picker-close-btn')?.addEventListener('click', close);
  backdrop.querySelector('#picker-done-btn')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  let pickerCatId = '';
  const loadPicker = async () => {
    const grid = backdrop.querySelector('#picker-grid-container');
    if (!grid) return;
    grid.innerHTML = `<div style="text-align: center; padding: 30px; color: var(--text-muted); grid-column: 1 / -1;">Loading...</div>`;

    try {
      const res = await api.getPrompts({
        page: 1,
        limit: 100,
        status: 'PUBLISHED',
        ...(pickerCatId ? { categoryId: pickerCatId } : {}),
      });
      const prompts = res.data || [];
      if (!prompts.length) {
        grid.innerHTML = `<div style="text-align: center; padding: 30px; color: var(--text-muted); grid-column: 1 / -1;">No published prompts in this category.</div>`;
        return;
      }

      const renderItems = () => {
        grid.innerHTML = prompts.map((p) => {
          const thumbUrl = p.media && p.media.length ? getUncroppedImageUrl(p.media[0]) : 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400';
          const isPinned = state.pinnedIds.includes(p.id);
          const pinRank = isPinned ? state.pinnedIds.indexOf(p.id) + 1 : 0;
          return `
            <div class="picker-item-card" data-id="${p.id}" style="border-radius: 8px; overflow: hidden; border: 2px solid ${isPinned ? '#f59e0b' : 'rgba(255,255,255,0.08)'}; cursor: pointer; background: #0f172a; display: flex; flex-direction: column;">
              <div style="position: relative; width: 100%; height: 115px; overflow: hidden;">
                <img src="${escapeHtml(thumbUrl)}" style="width: 100%; height: 100%; object-fit: cover;" />
                ${isPinned ? `<div style="position: absolute; top: 6px; left: 6px; background: #f59e0b; color: #000; font-size: 0.68rem; font-weight: 800; padding: 2px 6px; border-radius: 4px;">#${pinRank}</div>` : ''}
              </div>
              <div style="padding: 8px; display: flex; flex-direction: column; gap: 6px;">
                <span style="font-size: 0.72rem; color: var(--accent-cyan); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(
                  Array.isArray(p.categories) && p.categories.length
                    ? p.categories.map((c) => c.name).filter(Boolean).join(', ')
                    : (p.category ? p.category.name : 'Uncategorized')
                )}</span>
                <button class="btn ${isPinned ? 'btn-danger' : 'btn-secondary'} btn-sm" style="width: 100%; font-size: 0.7rem; padding: 3px 6px;">${isPinned ? 'Unpin' : 'Pin to Top'}</button>
              </div>
            </div>
          `;
        }).join('');

        grid.querySelectorAll('.picker-item-card').forEach((card) => {
          card.addEventListener('click', async () => {
            const promptId = card.getAttribute('data-id');
            const alreadyPinned = state.pinnedIds.includes(promptId);
            let schedulePayload = null;
            if (!alreadyPinned) {
              const startVal = backdrop.querySelector('#picker-start-date')?.value || '';
              const endVal = backdrop.querySelector('#picker-end-date')?.value || '';
              if (startVal && endVal && endVal < startVal) {
                toast.error('End date must be on or after start date');
                return;
              }
              schedulePayload = buildDateRangePayload(startVal, endVal);
            }
            try {
              const toggleRes = await api.toggleTopPinnedPrompt(promptId, schedulePayload);
              state.pinnedIds = toggleRes.data?.pinnedIds || [];
              renderItems();
              await loadPinnedData(container, router);
            } catch (err) {
              toast.error(err.message || 'Failed to update pin');
            }
          });
        });
      };

      renderItems();
    } catch (err) {
      grid.innerHTML = `<div style="color: #fb7185; padding: 20px;">Failed to load: ${escapeHtml(err.message)}</div>`;
    }
  };

  backdrop.querySelector('#picker-category-filter')?.addEventListener('change', (e) => {
    pickerCatId = e.target.value;
    loadPicker();
  });

  await loadPicker();
}
