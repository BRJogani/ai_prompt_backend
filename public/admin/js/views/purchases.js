import { api } from '../api.js';
import { toast } from '../toast.js';
import { modal } from '../modal.js';
import { escapeHtml } from '../utils.js';

let currentSearch = '';
let currentStatus = '';
let currentPage = 1;
const limit = 15;

export async function renderPurchases(container) {
  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 22px;">
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="view-title" style="display: flex; align-items: center; gap: 10px;">
            <i data-lucide="crown" style="width: 22px; height: 22px; color: #f59e0b;"></i>
            In-App Purchases
          </h1>
          <p class="view-subtitle">Google Play billing offer &amp; premium orders</p>
        </div>
        <button id="refresh-purchases-btn" class="btn btn-secondary btn-sm">
          <i data-lucide="refresh-cw" style="width: 14px; height: 14px;"></i> Refresh
        </button>
      </div>

      <!-- KPI Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px;">
        <div class="card" style="padding: 16px 18px; border-left: 3px solid #f59e0b;">
          <div style="font-size: 0.74rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Estimated Revenue</div>
          <div id="stat-revenue" style="font-size: 1.7rem; font-weight: 800; color: #fff; margin-top: 4px;">$0.00</div>
        </div>
        <div class="card" style="padding: 16px 18px; border-left: 3px solid #10b981;">
          <div style="font-size: 0.74rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Total Orders</div>
          <div id="stat-total-purchases" style="font-size: 1.7rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
        <div class="card" style="padding: 16px 18px; border-left: 3px solid #6366f1;">
          <div style="font-size: 0.74rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Pro Devices (Android)</div>
          <div id="stat-pro-users" style="font-size: 1.7rem; font-weight: 800; color: #fff; margin-top: 4px;">0</div>
        </div>
      </div>

      <!-- Compact IAP Offer Config -->
      <div class="card" style="border: 1px solid rgba(245, 158, 11, 0.3);">
        <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <span class="card-title"><i data-lucide="tag" style="color: #f59e0b;"></i> Offer Config</span>
            <span id="preview-iap-status" class="badge badge-success">ACTIVE</span>
            <div style="display: inline-flex; align-items: center; gap: 6px; background: rgba(255, 179, 0, 0.1); border: 1px solid rgba(255, 179, 0, 0.25); padding: 3px 10px; border-radius: 999px; font-size: 0.78rem;">
              <span style="color: #ffb300; font-weight: 700;" id="preview-iap-title">Pro Lifetime</span>
              <span style="color: #fff; font-weight: 700;" id="preview-iap-price">$4.99</span>
              <span style="color: #64748b; text-decoration: line-through;" id="preview-iap-original-price">$9.99</span>
              <span id="preview-iap-discount" class="badge" style="background: #ffb300; color: #000; font-weight: 800; font-size: 0.66rem; padding: 1px 5px; border-radius: 4px;">50% OFF</span>
            </div>
          </div>

          <div style="display: flex; align-items: center; gap: 12px;">
            <label style="display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font-size: 0.82rem; font-weight: 600; color: var(--text-secondary);">
              <label class="switch switch-sm">
                <input type="checkbox" id="iap-input-enabled" checked />
                <span class="slider"></span>
              </label>
              <span>Enabled</span>
            </label>
            <button id="save-iap-settings-btn" class="btn btn-primary btn-sm" style="background: #f59e0b; border-color: #d97706; color: #000; font-weight: 700;">
              <i data-lucide="check" style="width: 14px; height: 14px;"></i> Save
            </button>
          </div>
        </div>

        <div class="card-body" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px;">
          <div>
            <label class="form-label" for="iap-input-sku">Play Store SKU</label>
            <input type="text" id="iap-input-sku" class="input-text" style="font-family: monospace;" value="ai_prompt" />
          </div>
          <div>
            <label class="form-label" for="iap-input-title">Plan Title</label>
            <input type="text" id="iap-input-title" class="input-text" value="Viral AI Prompt Pro Lifetime" />
          </div>
          <div>
            <label class="form-label" for="iap-input-price">Offer Price</label>
            <input type="number" step="0.01" id="iap-input-price" class="input-text" value="4.99" />
          </div>
          <div>
            <label class="form-label" for="iap-input-original-price">Original Price</label>
            <input type="number" step="0.01" id="iap-input-original-price" class="input-text" value="9.99" />
          </div>
          <div>
            <label class="form-label" for="iap-input-discount">Badge</label>
            <input type="text" id="iap-input-discount" class="input-text" style="color: #f59e0b; font-weight: 700;" value="50% OFF" />
          </div>
          <div>
            <label class="form-label" for="iap-input-currency">Currency</label>
            <input type="text" id="iap-input-currency" class="input-text" value="USD" />
          </div>
        </div>
      </div>

      <!-- Orders Toolbar + Table -->
      <div class="card" style="padding: 0; overflow: hidden;">
        <div style="padding: 14px 18px; border-bottom: 1px solid var(--border-color); display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
          <div style="flex: 1; min-width: 220px; position: relative;">
            <i data-lucide="search" style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%); width: 15px; height: 15px; color: var(--text-muted);"></i>
            <input type="text" id="purchase-search-input" class="input-text" style="padding-left: 34px;" placeholder="Search Device ID, Order ID, or SKU..." value="${escapeHtml(currentSearch)}" />
          </div>
          <select id="purchase-status-filter" class="input-select" style="width: auto; min-width: 150px;">
            <option value="" ${currentStatus === '' ? 'selected' : ''}>All Statuses</option>
            <option value="COMPLETED" ${currentStatus === 'COMPLETED' ? 'selected' : ''}>Completed</option>
            <option value="RESTORED" ${currentStatus === 'RESTORED' ? 'selected' : ''}>Restored</option>
            <option value="PENDING" ${currentStatus === 'PENDING' ? 'selected' : ''}>Pending</option>
            <option value="FAILED" ${currentStatus === 'FAILED' ? 'selected' : ''}>Failed</option>
            <option value="REFUNDED" ${currentStatus === 'REFUNDED' ? 'selected' : ''}>Refunded</option>
          </select>
          <button id="reset-filters-btn" class="btn btn-secondary btn-sm">Reset</button>
        </div>

        <div id="purchases-table-container" style="min-height: 240px;">
          <div style="text-align: center; padding: 48px 20px; color: var(--text-muted);">Loading orders...</div>
        </div>
        <div id="purchases-pagination" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 18px; border-top: 1px solid var(--border-color); background: rgba(15, 23, 42, 0.4);"></div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  container.querySelector('#refresh-purchases-btn')?.addEventListener('click', () => {
    loadPurchasesData(container);
    loadPurchasesStats(container);
  });

  const searchInput = container.querySelector('#purchase-search-input');
  let searchTimeout;
  searchInput?.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      currentSearch = e.target.value.trim();
      currentPage = 1;
      loadPurchasesData(container);
    }, 350);
  });

  const statusFilter = container.querySelector('#purchase-status-filter');
  statusFilter?.addEventListener('change', (e) => {
    currentStatus = e.target.value;
    currentPage = 1;
    loadPurchasesData(container);
  });

  container.querySelector('#reset-filters-btn')?.addEventListener('click', () => {
    currentSearch = '';
    currentStatus = '';
    currentPage = 1;
    if (searchInput) searchInput.value = '';
    if (statusFilter) statusFilter.value = '';
    loadPurchasesData(container);
  });

  container.querySelector('#save-iap-settings-btn')?.addEventListener('click', () => saveIapConfig(container));

  ['#iap-input-title', '#iap-input-price', '#iap-input-original-price', '#iap-input-discount', '#iap-input-currency', '#iap-input-enabled'].forEach((sel) => {
    container.querySelector(sel)?.addEventListener('input', () => updateIapPreview(container));
    container.querySelector(sel)?.addEventListener('change', () => updateIapPreview(container));
  });

  loadPurchasesStats(container);
  loadIapConfig(container);
  loadPurchasesData(container);
}

async function loadIapConfig(container) {
  try {
    const res = await api.getPurchaseProducts();
    const data = res?.data || {};
    const setVal = (id, val) => {
      const el = container.querySelector(id);
      if (el && val !== undefined && val !== null) el.value = val;
    };

    setVal('#iap-input-sku', data.sku);
    setVal('#iap-input-price', data.price);
    setVal('#iap-input-original-price', data.originalPrice);
    setVal('#iap-input-discount', data.discount);
    setVal('#iap-input-currency', data.currency);
    setVal('#iap-input-title', data.title);

    const enabledInput = container.querySelector('#iap-input-enabled');
    if (enabledInput && data.enabled !== undefined) enabledInput.checked = Boolean(data.enabled);

    updateIapPreview(container);
  } catch (err) {
    console.error('Failed to load IAP config:', err);
  }
}

function updateIapPreview(container) {
  const title = container.querySelector('#iap-input-title')?.value.trim() || 'Pro Lifetime';
  const price = container.querySelector('#iap-input-price')?.value || '4.99';
  const origPrice = container.querySelector('#iap-input-original-price')?.value || '9.99';
  const discount = container.querySelector('#iap-input-discount')?.value.trim() || '';
  const currency = container.querySelector('#iap-input-currency')?.value || 'USD';
  const enabled = container.querySelector('#iap-input-enabled')?.checked;

  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'INR' ? '₹' : `${currency} `;

  const prevTitle = container.querySelector('#preview-iap-title');
  const prevPrice = container.querySelector('#preview-iap-price');
  const prevOrigPrice = container.querySelector('#preview-iap-original-price');
  const prevDiscount = container.querySelector('#preview-iap-discount');
  const prevStatus = container.querySelector('#preview-iap-status');

  if (prevTitle) prevTitle.textContent = title;
  if (prevPrice) prevPrice.textContent = `${symbol}${price}`;
  if (prevOrigPrice) prevOrigPrice.textContent = `${symbol}${origPrice}`;
  if (prevDiscount) {
    prevDiscount.textContent = discount;
    prevDiscount.style.display = discount ? 'inline-block' : 'none';
  }
  if (prevStatus) {
    prevStatus.textContent = enabled ? 'ACTIVE' : 'DISABLED';
    prevStatus.className = `badge ${enabled ? 'badge-success' : 'badge-danger'}`;
  }
}

async function saveIapConfig(container) {
  const saveBtn = container.querySelector('#save-iap-settings-btn');
  if (!saveBtn) return;
  saveBtn.disabled = true;

  try {
    const sku = container.querySelector('#iap-input-sku')?.value.trim() || 'ai_prompt';
    const price = container.querySelector('#iap-input-price')?.value.trim() || '4.99';
    const origPrice = container.querySelector('#iap-input-original-price')?.value.trim() || '9.99';
    const discount = container.querySelector('#iap-input-discount')?.value.trim() || '';
    const currency = container.querySelector('#iap-input-currency')?.value.trim() || 'USD';
    const title = container.querySelector('#iap-input-title')?.value.trim() || 'Viral AI Prompt Pro Lifetime';
    const enabled = container.querySelector('#iap-input-enabled')?.checked ? 'true' : 'false';

    await Promise.all([
      api.updateAppSetting('iap_sku', sku),
      api.updateAppSetting('iap_price', price),
      api.updateAppSetting('iap_original_price', origPrice),
      api.updateAppSetting('iap_discount', discount),
      api.updateAppSetting('iap_currency', currency),
      api.updateAppSetting('iap_title', title),
      api.updateAppSetting('iap_enabled', enabled),
    ]);

    updateIapPreview(container);
    toast.success('IAP config saved');
  } catch (err) {
    toast.error(err.message || 'Failed to save settings');
  } finally {
    saveBtn.disabled = false;
  }
}

async function loadPurchasesStats(container) {
  try {
    const res = await api.getPurchaseStats();
    const stats = res?.data;
    if (!stats) return;

    const revEl = container.querySelector('#stat-revenue');
    const totalEl = container.querySelector('#stat-total-purchases');
    const proEl = container.querySelector('#stat-pro-users');

    if (revEl) revEl.textContent = `$${(stats.totalRevenue || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (totalEl) totalEl.textContent = (stats.totalPurchases || 0).toLocaleString();
    if (proEl) proEl.textContent = (stats.activePremiumUsers || 0).toLocaleString();
  } catch (err) {
    console.error('Failed to load purchase metrics:', err);
  }
}

async function loadPurchasesData(container) {
  const tableContainer = container.querySelector('#purchases-table-container');
  const paginationContainer = container.querySelector('#purchases-pagination');
  if (!tableContainer) return;

  try {
    const params = { page: currentPage, limit };
    if (currentSearch) params.search = currentSearch;
    if (currentStatus) params.status = currentStatus;

    const res = await api.getPurchases(params);
    const purchases = Array.isArray(res.data) ? res.data : (res.data?.items || []);
    const total = res.pagination?.total ?? (res.data?.total ?? purchases.length);
    const totalPages = Math.ceil(total / limit) || 1;

    if (purchases.length === 0) {
      tableContainer.innerHTML = `
        <div style="text-align: center; padding: 52px 20px; color: var(--text-muted);">
          <i data-lucide="receipt" style="width: 34px; height: 34px; margin-bottom: 8px; color: #f59e0b;"></i>
          <div style="font-size: 1rem; color: #fff; font-weight: 600;">No Purchases Found</div>
          <div style="font-size: 0.84rem; margin-top: 4px;">${currentSearch || currentStatus ? 'No records match current filters.' : 'No orders recorded yet.'}</div>
        </div>
      `;
      if (paginationContainer) paginationContainer.innerHTML = '';
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    tableContainer.innerHTML = `
      <div style="overflow-x: auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Device ID</th>
              <th>SKU</th>
              <th>Order ID</th>
              <th>Price</th>
              <th>Status</th>
              <th>Date</th>
              <th style="text-align: right;">Receipt</th>
            </tr>
          </thead>
          <tbody>
            ${purchases.map((p) => {
              const uniqueId = p.user?.uniqueId || 'Unknown';
              const shortUid = uniqueId.length > 16 ? `${uniqueId.slice(0, 8)}...${uniqueId.slice(-6)}` : uniqueId;
              const orderId = p.orderId || '—';
              const shortOrder = orderId.length > 20 ? `${orderId.slice(0, 16)}...` : orderId;
              const dateStr = p.purchaseDate || p.createdAt;
              const formattedDate = dateStr ? new Date(dateStr).toLocaleString() : '—';
              const priceStr = p.price !== null && p.price !== undefined ? `$${Number(p.price).toFixed(2)} ${p.currency || 'USD'}` : '—';

              return `
                <tr>
                  <td>
                    <div style="display: flex; align-items: center; gap: 6px;">
                      <span style="font-family: monospace; font-size: 0.8rem;" title="${escapeHtml(uniqueId)}">${escapeHtml(shortUid)}</span>
                      <button class="btn-icon copy-uid-btn" data-uid="${escapeHtml(uniqueId)}" title="Copy Device ID" style="width: 24px; height: 24px;">
                        <i data-lucide="copy" style="width: 12px; height: 12px;"></i>
                      </button>
                    </div>
                    ${p.user?.deviceModel ? `<div style="font-size: 0.72rem; color: var(--text-muted);">${escapeHtml(p.user.deviceModel)}</div>` : ''}
                  </td>
                  <td><span class="badge badge-warning">${escapeHtml(p.productId)}</span></td>
                  <td><span style="font-family: monospace; font-size: 0.78rem; color: var(--text-secondary);" title="${escapeHtml(orderId)}">${escapeHtml(shortOrder)}</span></td>
                  <td style="font-weight: 700; color: #34d399;">${escapeHtml(priceStr)}</td>
                  <td>${getStatusBadge(p.status)}</td>
                  <td style="font-size: 0.8rem; color: var(--text-muted); white-space: nowrap;">${escapeHtml(formattedDate)}</td>
                  <td style="text-align: right;">
                    <button class="btn btn-secondary btn-sm view-purchase-btn" data-id="${escapeHtml(p.id)}">
                      <i data-lucide="file-text" style="width: 13px; height: 13px;"></i> View
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    if (paginationContainer) {
      paginationContainer.innerHTML = `
        <div style="font-size: 0.82rem; color: var(--text-muted);">
          ${(currentPage - 1) * limit + 1}-${Math.min(currentPage * limit, total)} of ${total}
        </div>
        <div style="display: flex; gap: 8px; align-items: center;">
          <button class="btn btn-secondary btn-sm" id="prev-page-btn" ${currentPage <= 1 ? 'disabled' : ''}>Prev</button>
          <span style="font-size: 0.82rem; color: var(--text-secondary);">${currentPage} / ${totalPages}</span>
          <button class="btn btn-secondary btn-sm" id="next-page-btn" ${currentPage >= totalPages ? 'disabled' : ''}>Next</button>
        </div>
      `;

      paginationContainer.querySelector('#prev-page-btn')?.addEventListener('click', () => {
        if (currentPage > 1) {
          currentPage--;
          loadPurchasesData(container);
        }
      });

      paginationContainer.querySelector('#next-page-btn')?.addEventListener('click', () => {
        if (currentPage < totalPages) {
          currentPage++;
          loadPurchasesData(container);
        }
      });
    }

    container.querySelectorAll('.copy-uid-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const uid = btn.getAttribute('data-uid');
        if (uid) {
          navigator.clipboard.writeText(uid);
          toast.success('Device ID copied');
        }
      });
    });

    container.querySelectorAll('.view-purchase-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const purchase = purchases.find((p) => p.id === id);
        if (purchase) showPurchaseDetailsModal(purchase);
      });
    });

    if (window.lucide) window.lucide.createIcons();
  } catch (err) {
    tableContainer.innerHTML = `<div style="text-align: center; padding: 36px; color: #fb7185;">Failed to load orders: ${escapeHtml(err.message)}</div>`;
  }
}

function showPurchaseDetailsModal(p) {
  let receiptFormatted = 'No receipt payload';
  if (p.rawReceipt) {
    try {
      receiptFormatted = JSON.stringify(JSON.parse(p.rawReceipt), null, 2);
    } catch {
      receiptFormatted = p.rawReceipt;
    }
  }

  const dateFormatted = (p.purchaseDate || p.createdAt) ? new Date(p.purchaseDate || p.createdAt).toUTCString() : '—';

  const bodyHtml = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; background: rgba(255,255,255,0.03); padding: 12px; border-radius: 10px; border: 1px solid var(--border-subtle);">
        <div>
          <div style="font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase;">SKU</div>
          <div style="font-weight: 700; color: #f59e0b;">${escapeHtml(p.productId)}</div>
        </div>
        <div>
          <div style="font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase;">Status</div>
          <div>${getStatusBadge(p.status)}</div>
        </div>
        <div>
          <div style="font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase;">Amount</div>
          <div style="font-weight: 700; color: #34d399;">$${Number(p.price || 0).toFixed(2)} ${escapeHtml(p.currency || 'USD')}</div>
        </div>
        <div>
          <div style="font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase;">Date</div>
          <div style="font-size: 0.82rem;">${escapeHtml(dateFormatted)}</div>
        </div>
      </div>

      <div style="font-size: 0.8rem;">
        <div style="color: var(--text-muted); font-size: 0.72rem;">Order ID</div>
        <div style="font-family: monospace; word-break: break-all; margin-bottom: 8px;">${escapeHtml(p.orderId || '—')}</div>
        <div style="color: var(--text-muted); font-size: 0.72rem;">Device UUID</div>
        <div style="font-family: monospace; word-break: break-all; margin-bottom: 8px;">${escapeHtml(p.user?.uniqueId || 'Unknown')}</div>
        ${p.purchaseToken ? `
          <div style="color: var(--text-muted); font-size: 0.72rem;">Purchase Token</div>
          <div style="font-family: monospace; word-break: break-all; max-height: 70px; overflow-y: auto;">${escapeHtml(p.purchaseToken)}</div>
        ` : ''}
      </div>

      <div>
        <div style="color: var(--text-muted); font-size: 0.72rem; text-transform: uppercase; font-weight: 600;">Receipt</div>
        <pre style="background: #090d16; border: 1px solid var(--border-subtle); padding: 10px; border-radius: 8px; font-family: monospace; font-size: 0.74rem; color: #93c5fd; max-height: 160px; overflow-y: auto; margin-top: 4px; white-space: pre-wrap; word-break: break-all;">${escapeHtml(receiptFormatted)}</pre>
      </div>
    </div>
  `;

  modal.dialog({
    title: 'Purchase Receipt',
    bodyHtml,
    confirmText: 'Done',
    cancelText: 'Close',
    maxWidth: '580px',
  });
}

function getStatusBadge(status) {
  const s = (status || '').toUpperCase();
  switch (s) {
    case 'COMPLETED':
      return `<span class="badge badge-success">COMPLETED</span>`;
    case 'RESTORED':
      return `<span class="badge badge-info">RESTORED</span>`;
    case 'PENDING':
      return `<span class="badge badge-warning">PENDING</span>`;
    case 'FAILED':
      return `<span class="badge badge-danger">FAILED</span>`;
    case 'REFUNDED':
      return `<span class="badge badge-neutral">REFUNDED</span>`;
    default:
      return `<span class="badge badge-neutral">${escapeHtml(status || '—')}</span>`;
  }
}
