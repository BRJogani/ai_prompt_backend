import { api } from '../api.js';
import { toast } from '../toast.js';
import { modal } from '../modal.js';
import { escapeHtml } from '../utils.js';

export async function renderPromptEditor(container, router, options = null) {
  const promptId = (typeof options === 'object' && options !== null) ? (options.promptId || options.id) : options;
  const returnTo = (typeof options === 'object' && options !== null && options.returnTo) ? options.returnTo : 'prompts';
  const defaults = (typeof options === 'object' && options !== null && options.defaults) ? options.defaults : {};
  const returnLabel = returnTo === 'reports' ? 'Back to Reports' : 'Back to Prompts';

  const isEdit = !!promptId;
  const defaultCatSet = new Set(Array.isArray(defaults.categoryIds) ? defaults.categoryIds : []);
  let prompt = null;
  let categories = [];
  let aiTools = [];
  let existingMedia = [];
  let newFilesQueue = []; // { file, previewUrl, type }

  container.innerHTML = `
    <div style="padding: 40px; text-align: center; color: var(--text-muted);">
      <i data-lucide="loader" style="width: 28px; height: 28px; animation: spin 1s linear infinite;"></i>
      <p style="margin-top: 12px;">Loading editor...</p>
    </div>
  `;
  if (window.lucide) window.lucide.createIcons();

  try {
    const [catRes, toolsRes, promptRes] = await Promise.all([
      api.getCategories().catch(() => ({ data: [] })),
      api.getAiTools().catch(() => ({ data: [] })),
      isEdit ? api.getPrompt(promptId).catch(() => ({ data: null })) : Promise.resolve({ data: null }),
    ]);

    categories = catRes.data || [];
    aiTools = toolsRes.data || [];
    prompt = promptRes.data || null;
    if (isEdit && !prompt) {
      toast.error('Prompt not found');
      router.navigate(returnTo);
      return;
    }
    if (prompt && prompt.media) {
      existingMedia = [...prompt.media].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    }
  } catch (err) {
    toast.error('Failed to load editor data');
    router.navigate(returnTo);
    return;
  }

  const selectedCatSet = new Set(
    isEdit
      ? [
          ...(Array.isArray(prompt?.categoryIds) ? prompt.categoryIds : []),
          ...(Array.isArray(prompt?.categories) ? prompt.categories.map((c) => c.id) : []),
          ...(prompt?.categoryId ? [prompt.categoryId] : []),
        ].filter(Boolean)
      : (Array.isArray(defaults.categoryIds) ? defaults.categoryIds : [])
  );
  const activeAiToolId = prompt?.aiToolId ?? defaults.aiToolId ?? '';
  const activeContentType = prompt?.contentType ?? defaults.contentType ?? 'IMAGE';
  const activeStatus = prompt?.status ?? defaults.status ?? 'DRAFT';
  const activeIsPremium = prompt ? Boolean(prompt.isPremium) : Boolean(defaults.isPremium);
  const activeViewCount = prompt?.viewCount ?? 0;
  const activeFavoriteCount = prompt?.favoriteCount ?? 0;
  const activeCopyCount = prompt?.copyCount ?? 0;
  const activeShareCount = prompt?.shareCount ?? 0;

  container.innerHTML = `
    <div class="editor-wrapper">
      <div class="editor-topbar">
        <div style="display: flex; align-items: center; gap: 16px;">
          <button class="btn btn-secondary btn-sm" id="editor-back-btn">
            <i data-lucide="arrow-left" style="width: 16px; height: 16px;"></i> ${returnLabel}
          </button>
          <div>
            <h2 style="font-family: 'Outfit', sans-serif; font-size: 1.25rem; font-weight: 700; color: #fff;">
              ${isEdit ? 'Edit Prompt' : 'New Prompt'}
            </h2>
            ${isEdit && prompt?.updatedAt ? `
              <div style="font-size: 0.76rem; color: var(--text-muted); margin-top: 2px;">
                Last updated: ${escapeHtml(new Date(prompt.updatedAt).toLocaleString())}
              </div>
            ` : ''}
          </div>
        </div>

        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary" id="editor-cancel-btn">Cancel</button>
          ${!isEdit ? `
            <button type="button" class="btn btn-secondary" id="editor-save-another-btn">
              <i data-lucide="plus-square" style="width: 15px; height: 15px;"></i> Save &amp; Add Another
            </button>
          ` : ''}
          <button type="button" class="btn btn-primary" id="editor-save-btn">
            <i data-lucide="check" style="width: 16px; height: 16px;"></i>
            ${isEdit ? 'Save Changes' : 'Publish'}
          </button>
        </div>
      </div>

      <div class="editor-grid">
        <!-- LEFT COLUMN -->
        <div style="display: flex; flex-direction: column; gap: 20px;">
          <div class="editor-section">
            <div class="editor-section-title">
              <i data-lucide="file-text" style="color: var(--primary);"></i>
              Prompt Details
            </div>

            <!-- Categories (Multi-Select Chips for Add & Edit) -->
            <div class="form-group">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                <label class="form-label" style="margin-bottom: 0;">Categories * <span style="font-size: 0.73rem; color: var(--text-muted); font-weight: normal;">(Select one or more)</span></label>
                <div style="display: flex; align-items: center; gap: 6px;">
                  <span id="selected-cat-count" class="badge badge-purple">${selectedCatSet.size} selected</span>
                  <button type="button" id="btn-cat-select-all" class="btn btn-secondary btn-sm" style="padding: 2px 8px; font-size: 0.72rem;">All</button>
                  <button type="button" id="btn-cat-clear" class="btn btn-secondary btn-sm" style="padding: 2px 8px; font-size: 0.72rem;">Clear</button>
                </div>
              </div>
              <input type="text" id="cat-search-filter" class="input-text" placeholder="Filter categories..." style="padding: 6px 12px; font-size: 0.8rem; margin-bottom: 8px;" />
              <div id="category-chips-list" style="display: flex; flex-wrap: wrap; gap: 8px; max-height: 150px; overflow-y: auto; padding: 10px; background: rgba(15, 23, 42, 0.8); border: 1px solid var(--border-subtle); border-radius: var(--radius-md);">
                ${categories.map((c) => {
                  const checked = selectedCatSet.has(c.id);
                  return `
                    <label class="cat-chip-label" data-name="${escapeHtml(c.name.toLowerCase())}" style="display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 20px; border: 1px solid ${checked ? '#6366f1' : 'rgba(255,255,255,0.1)'}; background: ${checked ? 'rgba(99, 102, 241, 0.25)' : 'rgba(255,255,255,0.03)'}; color: ${checked ? '#fff' : '#cbd5e1'}; cursor: pointer; user-select: none; transition: all 0.2s ease;">
                      <input type="checkbox" name="editor-category" value="${c.id}" ${checked ? 'checked' : ''} style="cursor: pointer; accent-color: #6366f1;" />
                      <span style="font-size: 0.82rem; font-weight: 500;">${escapeHtml(c.name)}</span>
                    </label>
                  `;
                }).join('')}
              </div>
            </div>

            <!-- AI Tool, Format, Status, Tier -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px;">
              <div class="form-group">
                <label class="form-label" for="editor-ai-tool">AI Tool</label>
                <select id="editor-ai-tool" class="input-select">
                  <option value="">None</option>
                  ${aiTools.map((t) => `<option value="${t.id}" ${activeAiToolId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}
                </select>
              </div>

              <div class="form-group">
                <label class="form-label" for="editor-content-type">Format</label>
                <select id="editor-content-type" class="input-select">
                  <option value="IMAGE" ${activeContentType === 'IMAGE' ? 'selected' : ''}>IMAGE</option>
                  <option value="VIDEO" ${activeContentType === 'VIDEO' ? 'selected' : ''}>VIDEO</option>
                  <option value="BOTH" ${activeContentType === 'BOTH' ? 'selected' : ''}>BOTH</option>
                </select>
              </div>

              <div class="form-group">
                <label class="form-label" for="editor-status">Status</label>
                <select id="editor-status" class="input-select">
                  <option value="PUBLISHED" ${activeStatus === 'PUBLISHED' ? 'selected' : ''}>PUBLISHED</option>
                  <option value="DRAFT" ${activeStatus === 'DRAFT' ? 'selected' : ''}>DRAFT</option>
                  <option value="REVIEW" ${activeStatus === 'REVIEW' ? 'selected' : ''}>REVIEW</option>
                  <option value="ARCHIVED" ${activeStatus === 'ARCHIVED' ? 'selected' : ''}>ARCHIVED</option>
                </select>
              </div>

              <div class="form-group">
                <label class="form-label" for="editor-is-premium">Tier</label>
                <select id="editor-is-premium" class="input-select">
                  <option value="false" ${!activeIsPremium ? 'selected' : ''}>FREE</option>
                  <option value="true" ${activeIsPremium ? 'selected' : ''}>PREMIUM</option>
                </select>
              </div>
            </div>

            <!-- Engagement Counters: Views, Favorites, Copies, Shares -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 12px;">
              <div class="form-group">
                <label class="form-label" for="editor-view-count">👁️ Views</label>
                <input type="number" id="editor-view-count" class="input-text" min="0" value="${activeViewCount}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="editor-favorite-count">❤️ Favorites</label>
                <input type="number" id="editor-favorite-count" class="input-text" min="0" value="${activeFavoriteCount}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="editor-copy-count">📋 Copies</label>
                <input type="number" id="editor-copy-count" class="input-text" min="0" value="${activeCopyCount}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="editor-share-count">↗️ Shares</label>
                <input type="number" id="editor-share-count" class="input-text" min="0" value="${activeShareCount}" />
              </div>
            </div>

            <!-- Prompt Text -->
            <div class="form-group">
              <label class="form-label" for="editor-prompt-text">Prompt Script *</label>
              <textarea id="editor-prompt-text" class="input-textarea" rows="6" placeholder="Paste prompt text users copy in the app..." style="font-family: monospace; font-size: 0.9rem; line-height: 1.55;" required>${escapeHtml(prompt?.promptText || '')}</textarea>
            </div>

            <!-- Description -->
            <div class="form-group">
              <label class="form-label" for="editor-description">Notes / Description <span style="font-size: 0.72rem; color: var(--text-muted);">(optional, max 500)</span></label>
              <textarea id="editor-description" class="input-textarea" rows="2" maxlength="500" placeholder="Short usage tip or style note...">${escapeHtml(prompt?.description || '')}</textarea>
            </div>

            <!-- Toggles Row -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px;">
              <div style="background: rgba(99, 102, 241, 0.08); border: 1px solid rgba(99, 102, 241, 0.25); border-radius: var(--radius-md); padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <span style="font-weight: 600; color: #fff; font-size: 0.86rem;">⭐ Prioritize in Feed</span>
                  <label class="switch switch-sm">
                    <input type="checkbox" id="editor-is-priority" ${(prompt && (prompt.isFeatured || (prompt.sortOrder && prompt.sortOrder > 0))) ? 'checked' : ''} />
                    <span class="slider"></span>
                  </label>
                </div>
                <div id="priority-rank-group" style="display: ${(prompt && (prompt.isFeatured || (prompt.sortOrder && prompt.sortOrder > 0))) ? 'flex' : 'none'}; align-items: center; gap: 8px;">
                  <span style="font-size: 0.76rem; color: var(--text-secondary);">Rank:</span>
                  <input type="number" id="editor-sort-order" class="input-text" min="0" max="9999" value="${prompt?.sortOrder ? prompt.sortOrder : 1}" style="width: 90px; padding: 4px 8px;" />
                </div>
              </div>

              <div style="background: rgba(6, 182, 212, 0.07); border: 1px solid rgba(6, 182, 212, 0.22); border-radius: var(--radius-md); padding: 12px 14px; display: flex; align-items: center; justify-content: space-between;">
                <span style="font-weight: 600; color: #fff; font-size: 0.86rem;">🎬 Video Enabled</span>
                <label class="switch switch-sm">
                  <input type="checkbox" id="editor-video-enabled" ${prompt?.videoEnabled ? 'checked' : ''} />
                  <span class="slider"></span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- RIGHT COLUMN: Media Assets -->
        <div style="display: flex; flex-direction: column; gap: 20px;">
          <div class="editor-section">
            <div class="editor-section-title">
              <i data-lucide="image" style="color: var(--accent-emerald);"></i>
              Visual Media
            </div>

            <div class="media-dropzone" id="media-dropzone">
              <div class="media-dropzone-icon">
                <i data-lucide="upload-cloud" style="width: 24px; height: 24px;"></i>
              </div>
              <div style="font-weight: 600; color: #fff; font-size: 0.9rem;">Click or drop images / videos</div>
              <div style="font-size: 0.76rem; color: var(--text-muted);">PNG, JPG, WebP, MP4, WebM</div>
              <input type="file" id="media-file-input" accept="image/*,video/*" multiple style="display: none;" />
            </div>

            <div>
              <div style="font-size: 0.76rem; font-weight: 600; text-transform: uppercase; color: var(--text-muted); margin-bottom: 8px;">
                Attached Assets ${isEdit ? '(use arrows to reorder)' : ''}
              </div>
              <div class="media-preview-grid" id="media-preview-grid"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  renderMediaGallery();

  // Multi-category interaction (Create mode)
  function updateCategorySelectionUi() {
    const checked = container.querySelectorAll('input[name="editor-category"]:checked');
    const countEl = container.querySelector('#selected-cat-count');
    if (countEl) countEl.textContent = `${checked.length} selected`;

    container.querySelectorAll('.cat-chip-label').forEach((label) => {
      const cb = label.querySelector('input[name="editor-category"]');
      if (cb && cb.checked) {
        label.style.border = '1px solid #6366f1';
        label.style.background = 'rgba(99, 102, 241, 0.25)';
        label.style.color = '#fff';
      } else {
        label.style.border = '1px solid rgba(255,255,255,0.1)';
        label.style.background = 'rgba(255,255,255,0.03)';
        label.style.color = '#cbd5e1';
      }
    });
  }

  container.querySelector('#cat-search-filter')?.addEventListener('input', (e) => {
    const val = e.target.value.toLowerCase().trim();
    container.querySelectorAll('.cat-chip-label').forEach((label) => {
      const name = label.getAttribute('data-name') || '';
      label.style.display = name.includes(val) ? 'inline-flex' : 'none';
    });
  });

  container.querySelector('#btn-cat-select-all')?.addEventListener('click', () => {
    container.querySelectorAll('input[name="editor-category"]').forEach((cb) => { cb.checked = true; });
    updateCategorySelectionUi();
  });

  container.querySelector('#btn-cat-clear')?.addEventListener('click', () => {
    container.querySelectorAll('input[name="editor-category"]').forEach((cb) => { cb.checked = false; });
    updateCategorySelectionUi();
  });

  container.querySelectorAll('input[name="editor-category"]').forEach((cb) => {
    cb.addEventListener('change', updateCategorySelectionUi);
  });

  const priorityToggle = container.querySelector('#editor-is-priority');
  const priorityRankGroup = container.querySelector('#priority-rank-group');
  priorityToggle?.addEventListener('change', (e) => {
    if (priorityRankGroup) priorityRankGroup.style.display = e.target.checked ? 'flex' : 'none';
  });

  container.querySelector('#editor-back-btn')?.addEventListener('click', () => router.navigate(returnTo));
  container.querySelector('#editor-cancel-btn')?.addEventListener('click', () => router.navigate(returnTo));

  const dropzone = container.querySelector('#media-dropzone');
  const fileInput = container.querySelector('#media-file-input');

  dropzone?.addEventListener('click', () => fileInput.click());
  dropzone?.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files?.length) handleNewFiles(Array.from(e.dataTransfer.files));
  });
  fileInput?.addEventListener('change', (e) => {
    if (e.target.files?.length) handleNewFiles(Array.from(e.target.files));
  });

  function handleNewFiles(files) {
    for (const file of files) {
      const type = file.type.startsWith('video/') ? 'VIDEO' : 'IMAGE';
      newFilesQueue.push({ file, previewUrl: URL.createObjectURL(file), type });
    }
    renderMediaGallery();
  }

  async function saveExistingMediaOrder() {
    if (!promptId || existingMedia.length < 2) return;
    const order = existingMedia.map((m, i) => ({ id: m.id, sortOrder: i }));
    try {
      await api.reorderMedia(promptId, order);
      toast.success('Media order updated');
    } catch (err) {
      toast.error(err.message || 'Failed to reorder media');
    }
  }

  function renderMediaGallery() {
    const grid = container.querySelector('#media-preview-grid');
    if (!grid) return;

    if (existingMedia.length === 0 && newFilesQueue.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; padding: 20px; text-align: center; color: var(--text-muted); font-size: 0.82rem; background: rgba(0,0,0,0.15); border-radius: var(--radius-md); border: 1px dashed var(--border-subtle);">
          No media attached yet.
        </div>
      `;
      return;
    }

    let html = '';

    existingMedia.forEach((m, idx) => {
      const isVideo = m.mediaType === 'VIDEO';
      const rawUrl = m.mediaUrl || m.secureUrl || m.thumbnailUrl || '';
      const url = rawUrl.replace(/\/c_thumb,g_auto[^\/]*\//, '/c_limit,w_1600/');
      const safeTitle = escapeHtml(prompt?.title || `Asset ${idx + 1}`);
      html += `
        <div class="media-card" data-existing-id="${m.id}" data-url="${escapeHtml(url)}" data-title="${safeTitle}" style="cursor: pointer;">
          ${isVideo ? `<video src="${escapeHtml(m.secureUrl || m.mediaUrl)}" muted autoplay loop></video>` : `<img src="${escapeHtml(url)}" alt="Preview" />`}
          <span class="media-card-badge">${isVideo ? 'VIDEO' : 'IMAGE'}${idx === 0 ? ' • Primary' : ''}</span>
          ${existingMedia.length > 1 ? `
            <div style="position: absolute; bottom: 8px; left: 8px; display: flex; gap: 4px; z-index: 2;">
              <button type="button" class="btn-icon media-move-btn" data-idx="${idx}" data-dir="-1" ${idx === 0 ? 'disabled style="opacity:0.4; width:24px; height:24px;"' : 'style="width:24px; height:24px; background:rgba(15,23,42,0.85);"'}>
                <i data-lucide="chevron-left" style="width: 13px; height: 13px;"></i>
              </button>
              <button type="button" class="btn-icon media-move-btn" data-idx="${idx}" data-dir="1" ${idx === existingMedia.length - 1 ? 'disabled style="opacity:0.4; width:24px; height:24px;"' : 'style="width:24px; height:24px; background:rgba(15,23,42,0.85);"'}>
                <i data-lucide="chevron-right" style="width: 13px; height: 13px;"></i>
              </button>
            </div>
          ` : ''}
          <button type="button" class="media-card-delete delete-existing-media" data-id="${m.id}" title="Remove Media">
            <i data-lucide="trash" style="width: 14px; height: 14px;"></i>
          </button>
        </div>
      `;
    });

    newFilesQueue.forEach((q, idx) => {
      const isVideo = q.type === 'VIDEO';
      const safeTitle = escapeHtml(prompt?.title || `Queued ${idx + 1}`);
      html += `
        <div class="media-card" data-queue-idx="${idx}" data-url="${escapeHtml(q.previewUrl)}" data-title="${safeTitle}" style="border: 2px dashed var(--accent-cyan); cursor: pointer;">
          ${isVideo ? `<video src="${escapeHtml(q.previewUrl)}" muted autoplay loop></video>` : `<img src="${escapeHtml(q.previewUrl)}" alt="Queued" />`}
          <span class="media-card-badge" style="background: var(--accent-cyan); color: #000;">Queued</span>
          <button type="button" class="media-card-delete delete-queued-media" data-queue-idx="${idx}" title="Cancel File">
            <i data-lucide="x" style="width: 14px; height: 14px;"></i>
          </button>
        </div>
      `;
    });

    grid.innerHTML = html;
    if (window.lucide) window.lucide.createIcons();

    grid.querySelectorAll('.media-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.media-card-delete') || e.target.closest('.media-move-btn')) return;
        const url = card.getAttribute('data-url');
        const title = card.getAttribute('data-title') || 'Prompt Preview';
        if (url) modal.imageLightbox(url, title);
      });
    });

    grid.querySelectorAll('.media-move-btn').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        const dir = parseInt(btn.getAttribute('data-dir'), 10);
        const target = idx + dir;
        if (target < 0 || target >= existingMedia.length) return;
        const [moved] = existingMedia.splice(idx, 1);
        existingMedia.splice(target, 0, moved);
        renderMediaGallery();
        await saveExistingMediaOrder();
      });
    });

    grid.querySelectorAll('.delete-existing-media').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mId = btn.getAttribute('data-id');
        modal.confirm({
          title: 'Remove Media',
          message: 'Remove this media asset from the prompt?',
          confirmText: 'Remove',
          confirmType: 'danger',
          onConfirm: async () => {
            if (promptId) {
              await api.deletePromptMedia(promptId, mId);
              toast.success('Media removed');
            }
            existingMedia = existingMedia.filter((m) => m.id !== mId);
            renderMediaGallery();
          },
        });
      });
    });

    grid.querySelectorAll('.delete-queued-media').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qIdx = parseInt(btn.getAttribute('data-queue-idx'), 10);
        newFilesQueue.splice(qIdx, 1);
        renderMediaGallery();
      });
    });
  }

  const saveBtn = container.querySelector('#editor-save-btn');
  const saveAnotherBtn = container.querySelector('#editor-save-another-btn');

  async function executeSave({ addAnother = false } = {}) {
    const categoryIds = Array.from(container.querySelectorAll('input[name="editor-category"]:checked')).map((cb) => cb.value);
    if (categoryIds.length === 0) {
      toast.error('Please select at least one category');
      return;
    }
    const categoryId = categoryIds[0];

    const promptText = container.querySelector('#editor-prompt-text').value.trim();
    if (!promptText) {
      toast.error('Prompt script text is required');
      container.querySelector('#editor-prompt-text').focus();
      return;
    }

    const description = container.querySelector('#editor-description').value.trim();
    const aiToolId = container.querySelector('#editor-ai-tool')?.value || '';
    const contentType = container.querySelector('#editor-content-type').value;
    const status = container.querySelector('#editor-status').value;
    const isPremium = container.querySelector('#editor-is-premium')?.value === 'true';
    const parseNonNegInt = (selector) => {
      const parsed = parseInt(container.querySelector(selector)?.value || '0', 10);
      return Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
    };
    const viewCount = parseNonNegInt('#editor-view-count');
    const favoriteCount = parseNonNegInt('#editor-favorite-count');
    const copyCount = parseNonNegInt('#editor-copy-count');
    const shareCount = parseNonNegInt('#editor-share-count');
    const isPriority = container.querySelector('#editor-is-priority')?.checked ?? false;
    const sortOrderVal = isPriority ? parseInt(container.querySelector('#editor-sort-order')?.value || '1', 10) : 0;
    const sortOrder = isNaN(sortOrderVal) ? (isPriority ? 1 : 0) : sortOrderVal;
    const videoEnabled = container.querySelector('#editor-video-enabled')?.checked ?? false;

    const payload = {
      ...(description ? { description } : {}),
      ...(aiToolId ? { aiToolId } : {}),
      categoryId,
      categoryIds,
      contentType,
      status,
      isPremium,
      viewCount,
      favoriteCount,
      copyCount,
      shareCount,
      isFeatured: isPriority,
      sortOrder,
      videoEnabled,
      promptText,
    };

    if (saveBtn) saveBtn.disabled = true;
    if (saveAnotherBtn) saveAnotherBtn.disabled = true;
    const activeBtn = addAnother && saveAnotherBtn ? saveAnotherBtn : saveBtn;
    const origHtml = activeBtn ? activeBtn.innerHTML : '';
    if (activeBtn) {
      activeBtn.innerHTML = `<i data-lucide="loader" style="width: 15px; height: 15px; animation: spin 1s linear infinite;"></i> Saving...`;
      if (window.lucide) window.lucide.createIcons();
    }

    try {
      let targetIds = [];
      if (isEdit) {
        await api.updatePrompt(promptId, payload);
        targetIds = [promptId];
      } else {
        const createRes = await api.createPrompt(payload);
        targetIds = (createRes.data && Array.isArray(createRes.data.createdIds))
          ? createRes.data.createdIds
          : [createRes.data.id];
      }

      if (newFilesQueue.length > 0 && targetIds.length > 0) {
        if (activeBtn) {
          activeBtn.innerHTML = `<i data-lucide="upload-cloud" style="width: 15px; height: 15px;"></i> Uploading...`;
          if (window.lucide) window.lucide.createIcons();
        }
        for (const targetId of targetIds) {
          for (const item of newFilesQueue) {
            try {
              await api.uploadPromptMedia(targetId, item.file);
            } catch (uploadErr) {
              toast.error(`Media upload error: ${uploadErr.message}`);
            }
          }
        }
      }

      toast.success(isEdit ? 'Prompt updated' : (targetIds.length > 1 ? `Created across ${targetIds.length} categories` : 'Prompt created'));
      if (addAnother && !isEdit) {
        renderPromptEditor(container, router, {
          returnTo,
          defaults: { categoryIds, aiToolId, contentType, status, isPremium },
        });
      } else {
        router.navigate(returnTo, returnTo === 'prompts' ? { refresh: true } : {});
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save prompt');
      if (saveBtn) saveBtn.disabled = false;
      if (saveAnotherBtn) saveAnotherBtn.disabled = false;
      if (activeBtn) {
        activeBtn.innerHTML = origHtml;
        if (window.lucide) window.lucide.createIcons();
      }
    }
  }

  saveBtn?.addEventListener('click', () => executeSave({ addAnother: false }));
  saveAnotherBtn?.addEventListener('click', () => executeSave({ addAnother: true }));
}
