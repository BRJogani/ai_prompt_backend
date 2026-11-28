import { api } from '../api.js';
import { toast } from '../toast.js';
import { modal } from '../modal.js';
import { escapeHtml } from '../utils.js';

let currentStatusFilter = '';
let currentReasonFilter = '';
let currentPage = 1;
const limit = 15;

// Session cache for prompt thumbnails hydrated via /admin/prompts/:id
const promptThumbCache = new Map();

const REASON_LABELS = {
  INAPPROPRIATE: { label: 'Inappropriate Content', color: '#ef4444' },
  BROKEN_CONTENT: { label: 'Broken Media / Prompt', color: '#f59e0b' },
  WRONG_CATEGORY: { label: 'Wrong Category', color: '#3b82f6' },
  COPYRIGHT: { label: 'Copyright / IP', color: '#ec4899' },
  OTHER: { label: 'Other', color: '#94a3b8' },
};

function toUncroppedUrl(rawUrl) {
  if (!rawUrl) return '';
  return String(rawUrl).replace(/\/c_thumb,g_auto[^\/]*\//, '/c_limit,w_1600/');
}

async function resolvePromptThumbs(reports) {
  const missingIds = Array.from(
    new Set(
      reports
        .filter((r) => r.promptId && !r.prompt?.media?.length && !promptThumbCache.has(r.promptId))
        .map((r) => r.promptId)
    )
  );

  if (!missingIds.length) return;

  await Promise.all(
    missingIds.map(async (id) => {
      try {
        const res = await api.getPrompt(id);
        const m = res?.data?.media?.[0];
        const raw = m ? (m.thumbnailUrl || m.mediaUrl || m.secureUrl || '') : '';
        promptThumbCache.set(id, toUncroppedUrl(raw));
      } catch {
        promptThumbCache.set(id, '');
      }
    })
  );
}

export async function renderReports(container, app) {
  container.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">User Reports &amp; Moderation</h1>
        <p class="view-subtitle">Review flagged prompts and manage report resolutions</p>
      </div>
    </div>

    <!-- Filters Bar -->
    <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; border-bottom: 1px solid var(--border-color); padding-bottom: 12px; flex-wrap: wrap;">
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="btn btn-sm ${currentStatusFilter === '' ? 'btn-primary' : 'btn-secondary'} filter-tab" data-status="">
          All
        </button>
        <button class="btn btn-sm ${currentStatusFilter === 'PENDING' ? 'btn-primary' : 'btn-secondary'} filter-tab" data-status="PENDING">
          Pending
        </button>
        <button class="btn btn-sm ${currentStatusFilter === 'REVIEWED' ? 'btn-primary' : 'btn-secondary'} filter-tab" data-status="REVIEWED">
          Reviewed
        </button>
        <button class="btn btn-sm ${currentStatusFilter === 'RESOLVED' ? 'btn-primary' : 'btn-secondary'} filter-tab" data-status="RESOLVED">
          Resolved
        </button>
        <button class="btn btn-sm ${currentStatusFilter === 'DISMISSED' ? 'btn-primary' : 'btn-secondary'} filter-tab" data-status="DISMISSED">
          Dismissed
        </button>
      </div>

      <div style="display: flex; align-items: center; gap: 8px;">
        <label for="reports-reason-filter" style="font-size: 0.8rem; color: var(--text-secondary); font-weight: 600;">Reason:</label>
        <select id="reports-reason-filter" class="input-select" style="width: auto; min-width: 190px; padding: 6px 12px; font-size: 0.82rem;">
          <option value="" ${currentReasonFilter === '' ? 'selected' : ''}>All Reasons</option>
          ${Object.entries(REASON_LABELS).map(([key, cfg]) => `
            <option value="${key}" ${currentReasonFilter === key ? 'selected' : ''}>${escapeHtml(cfg.label)}</option>
          `).join('')}
        </select>
      </div>
    </div>

    <!-- Reports Table Card -->
    <div class="card" style="padding: 0; overflow: hidden;">
      <div id="reports-table-container" style="min-height: 250px; position: relative;">
        <div style="text-align: center; padding: 40px; color: var(--text-muted);">
          <i data-lucide="loader-2" class="spin" style="width: 28px; height: 28px; margin-bottom: 10px;"></i>
          <p>Loading reports...</p>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  container.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      currentStatusFilter = tab.getAttribute('data-status') || '';
      currentPage = 1;
      renderReports(container, app);
    });
  });

  container.querySelector('#reports-reason-filter')?.addEventListener('change', (e) => {
    currentReasonFilter = e.target.value;
    currentPage = 1;
    loadReportsData(container, app);
  });

  await loadReportsData(container, app);
}

async function loadReportsData(container, app) {
  const tableContainer = container.querySelector('#reports-table-container');
  if (!tableContainer) return;

  try {
    // Backend list endpoint only filters by status natively; fetch batch when reason filter is active
    const params = {
      page: currentReasonFilter ? 1 : currentPage,
      limit: currentReasonFilter ? 100 : limit,
    };
    if (currentStatusFilter) params.status = currentStatusFilter;

    const res = await api.getReports(params);
    const rawReports = Array.isArray(res.data) ? res.data : (res.data?.items || []);
    const allFiltered = currentReasonFilter
      ? rawReports.filter((r) => r.reason === currentReasonFilter)
      : rawReports;

    const total = currentReasonFilter
      ? allFiltered.length
      : (res.pagination?.total ?? (res.data?.total ?? allFiltered.length));
    const totalPages = Math.ceil(total / limit) || 1;
    if (currentPage > totalPages) currentPage = totalPages;

    const reports = currentReasonFilter
      ? allFiltered.slice((currentPage - 1) * limit, currentPage * limit)
      : allFiltered;

    if (reports.length === 0) {
      tableContainer.innerHTML = `
        <div style="text-align: center; padding: 54px 20px; color: var(--text-muted);">
          <i data-lucide="shield-check" style="width: 40px; height: 40px; margin-bottom: 10px; color: var(--accent-emerald);"></i>
          <h3 style="font-size: 1.05rem; color: #fff; font-weight: 600; margin-bottom: 4px;">No Reports Found</h3>
          <p style="font-size: 0.85rem;">No reports match the current filters.</p>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    await resolvePromptThumbs(reports);

    const getStatusBadge = (status) => {
      switch (status) {
        case 'PENDING': return '<span class="badge badge-warning"><i data-lucide="clock" style="width: 12px; height: 12px;"></i> PENDING</span>';
        case 'REVIEWED': return '<span class="badge badge-info"><i data-lucide="eye" style="width: 12px; height: 12px;"></i> REVIEWED</span>';
        case 'RESOLVED': return '<span class="badge badge-success"><i data-lucide="check-circle" style="width: 12px; height: 12px;"></i> RESOLVED</span>';
        case 'DISMISSED': return '<span class="badge badge-neutral"><i data-lucide="x-circle" style="width: 12px; height: 12px;"></i> DISMISSED</span>';
        default: return `<span class="badge badge-neutral">${escapeHtml(status)}</span>`;
      }
    };

    const getReasonLabel = (reason) => {
      const cfg = REASON_LABELS[reason];
      if (cfg) {
        return `<span style="color: ${cfg.color}; font-weight: 600;">${escapeHtml(cfg.label)}</span>`;
      }
      return `<span style="color: #94a3b8; font-weight: 600;">${escapeHtml(reason || 'Other')}</span>`;
    };

    tableContainer.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Status</th>
            <th>Reason</th>
            <th>User Note</th>
            <th>Reported Prompt</th>
            <th>Prompt Status</th>
            <th>Reported At</th>
            <th style="text-align: right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${reports.map((report) => {
            const rawMedia = report.prompt?.media?.[0];
            const thumbUrl = toUncroppedUrl(
              (rawMedia && (rawMedia.thumbnailUrl || rawMedia.mediaUrl || rawMedia.secureUrl)) ||
              promptThumbCache.get(report.promptId) ||
              ''
            );
            const promptTitle = report.prompt?.title || (`Prompt #${report.promptId ? report.promptId.slice(-6) : ''}`);
            const userNote = (report.description || '').trim();

            return `
              <tr>
                <td>${getStatusBadge(report.status)}</td>
                <td>${getReasonLabel(report.reason)}</td>
                <td style="max-width: 240px;">
                  <div style="font-size: 0.875rem; color: #f1f5f9; font-weight: 500; margin-bottom: 2px;">
                    ${userNote ? escapeHtml(userNote) : '<span style="color: var(--text-muted);">-</span>'}
                  </div>
                  <div style="font-size: 0.74rem; color: var(--text-muted);">
                    User: <code style="font-size: 0.71rem; color: #94a3b8;">${escapeHtml(report.userId || 'Anonymous')}</code>
                  </div>
                </td>
                <td>
                  <div style="display: flex; align-items: center; gap: 10px;">
                    ${thumbUrl ? `
                      <img
                        src="${escapeHtml(thumbUrl)}"
                        class="thumbnail-preview report-thumb-click"
                        alt="${escapeHtml(promptTitle)}"
                        data-full-url="${escapeHtml(thumbUrl)}"
                        data-title="${escapeHtml(promptTitle)}"
                        title="Click to preview image"
                      />
                    ` : `
                      <div style="width: 48px; height: 48px; border-radius: var(--radius-sm); background: rgba(255,255,255,0.04); border: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: center; color: var(--text-muted); flex-shrink: 0;">
                        <i data-lucide="image-off" style="width: 16px; height: 16px;"></i>
                      </div>
                    `}
                    <div style="min-width: 0;">
                      <div style="font-weight: 600; font-size: 0.85rem; color: #fff; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-bottom: 4px;" title="${escapeHtml(promptTitle)}">
                        ${escapeHtml(promptTitle)}
                      </div>
                      <button class="btn btn-secondary btn-sm open-prompt-btn" data-prompt-id="${escapeHtml(report.promptId)}" title="Open in Editor" style="padding: 2px 8px; font-size: 0.74rem;">
                        <i data-lucide="external-link" style="width: 12px; height: 12px;"></i> Edit
                      </button>
                    </div>
                  </div>
                </td>
                <td>
                  <select class="input-select prompt-status-select" data-report-id="${report.id}" data-prompt-id="${report.promptId}" style="width: auto; padding: 4px 8px; font-size: 0.75rem; border-radius: 6px; background: rgba(15, 23, 42, 0.8); border: 1px solid var(--border-color); color: ${report.prompt?.status === 'PUBLISHED' ? '#34d399' : (report.prompt?.status === 'ARCHIVED' ? '#f87171' : '#f59e0b')}; font-weight: 700;">
                    <option value="PUBLISHED" ${report.prompt?.status === 'PUBLISHED' ? 'selected' : ''}>PUBLISHED</option>
                    <option value="DRAFT" ${report.prompt?.status === 'DRAFT' ? 'selected' : ''}>DRAFT</option>
                    <option value="REVIEW" ${report.prompt?.status === 'REVIEW' ? 'selected' : ''}>REVIEW</option>
                    <option value="ARCHIVED" ${report.prompt?.status === 'ARCHIVED' ? 'selected' : ''}>ARCHIVED</option>
                  </select>
                </td>
                <td style="font-size: 0.8rem; color: var(--text-muted); white-space: nowrap;">
                  ${new Date(report.createdAt).toLocaleString()}
                </td>
                <td style="text-align: right; white-space: nowrap;">
                  <div style="display: inline-flex; gap: 6px;">
                    ${report.status === 'PENDING' ? `
                      <button class="btn btn-secondary btn-sm update-status-btn" data-id="${report.id}" data-status="REVIEWED" title="Mark as Reviewed">
                        <i data-lucide="eye" style="width: 13px; height: 13px;"></i> Review
                      </button>
                    ` : ''}
                    ${report.status !== 'RESOLVED' ? `
                      <button class="btn btn-primary btn-sm update-status-btn" data-id="${report.id}" data-status="RESOLVED" title="Mark as Resolved">
                        <i data-lucide="check" style="width: 13px; height: 13px;"></i> Resolve
                      </button>
                    ` : ''}
                    ${report.status !== 'DISMISSED' ? `
                      <button class="btn btn-secondary btn-sm update-status-btn" data-id="${report.id}" data-status="DISMISSED" title="Dismiss Report">
                        <i data-lucide="x" style="width: 13px; height: 13px;"></i> Dismiss
                      </button>
                    ` : ''}
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>

      <!-- Pagination -->
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 14px 20px; border-top: 1px solid var(--border-color); background: rgba(0,0,0,0.15);">
        <div style="font-size: 0.85rem; color: var(--text-muted);">
          Showing ${(currentPage - 1) * limit + 1} - ${Math.min(currentPage * limit, total)} of ${total} reports
        </div>
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-secondary btn-sm" id="prev-page-btn" ${currentPage <= 1 ? 'disabled' : ''}>
            <i data-lucide="chevron-left" style="width: 14px; height: 14px;"></i> Prev
          </button>
          <span style="display: flex; align-items: center; font-size: 0.85rem; padding: 0 8px; color: var(--text-main);">
            ${currentPage} / ${totalPages}
          </span>
          <button class="btn btn-secondary btn-sm" id="next-page-btn" ${currentPage >= totalPages ? 'disabled' : ''}>
            Next <i data-lucide="chevron-right" style="width: 14px; height: 14px;"></i>
          </button>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    tableContainer.querySelectorAll('.report-thumb-click').forEach((img) => {
      img.addEventListener('click', () => {
        const url = img.getAttribute('data-full-url');
        const title = img.getAttribute('data-title') || 'Prompt Preview';
        if (url) modal.imageLightbox(url, title);
      });
    });

    tableContainer.querySelectorAll('.open-prompt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const promptId = btn.getAttribute('data-prompt-id');
        if (promptId && app) {
          app.navigate('prompt-editor', { promptId, returnTo: 'reports' });
        }
      });
    });

    tableContainer.querySelectorAll('.prompt-status-select').forEach((select) => {
      select.addEventListener('change', async (e) => {
        const reportId = select.getAttribute('data-report-id');
        const promptId = select.getAttribute('data-prompt-id');
        const newStatus = e.target.value;
        select.disabled = true;
        try {
          if (reportId && typeof api.updateReportPromptStatus === 'function') {
            await api.updateReportPromptStatus(reportId, newStatus);
          } else {
            await api.updatePrompt(promptId, { status: newStatus });
          }
          toast.success(`Prompt status changed to ${newStatus}`);
          select.style.color = newStatus === 'PUBLISHED' ? '#34d399' : (newStatus === 'ARCHIVED' ? '#f87171' : '#f59e0b');
        } catch (err) {
          toast.error(err.message || 'Failed to update prompt status');
          loadReportsData(container, app);
        } finally {
          select.disabled = false;
        }
      });
    });

    tableContainer.querySelectorAll('.update-status-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reportId = btn.getAttribute('data-id');
        const newStatus = btn.getAttribute('data-status');
        btn.disabled = true;
        try {
          await api.updateReportStatus(reportId, newStatus);
          toast.success(`Report updated to ${newStatus}`);
          app?.refreshPendingReportsBadge?.();
          await loadReportsData(container, app);
        } catch (err) {
          toast.error(err.message || 'Failed to update report status');
          btn.disabled = false;
        }
      });
    });

    tableContainer.querySelector('#prev-page-btn')?.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        loadReportsData(container, app);
      }
    });

    tableContainer.querySelector('#next-page-btn')?.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage++;
        loadReportsData(container, app);
      }
    });
  } catch (err) {
    tableContainer.innerHTML = `
      <div style="text-align: center; padding: 40px; color: #ef4444;">
        <i data-lucide="alert-triangle" style="width: 32px; height: 32px; margin-bottom: 10px;"></i>
        <p>Failed to load reports: ${escapeHtml(err.message)}</p>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
  }
}
