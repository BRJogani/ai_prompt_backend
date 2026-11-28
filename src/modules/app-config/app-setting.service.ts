import { appSettingRepository } from './app-setting.repository';
import { NotFoundError, ConflictError, ValidationError } from '@utils/ApiError';
import { recordAuditLog } from '@services/audit.service';
import { AUDIT_ACTIONS } from '@constants/adminActions';

export interface TopPinnedEntry {
  promptId: string;
  startDate: string | null;
  endDate: string | null;
  startAt: string | null;
  endAt: string | null;
}

export interface TopPinnedEntryWithStatus extends TopPinnedEntry {
  scheduleStatus: 'ACTIVE' | 'SCHEDULED';
}

export interface TopPinnedScheduleInput {
  startDate?: string | null;
  endDate?: string | null;
  startAt?: string | null;
  endAt?: string | null;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoTimestamp(value: string): boolean {
  return !Number.isNaN(Date.parse(value));
}

function normalizeScheduleInput(input?: TopPinnedScheduleInput | null): Omit<TopPinnedEntry, 'promptId'> {
  const rawStartDate = typeof input?.startDate === 'string' && input.startDate.trim() ? input.startDate.trim() : null;
  const rawEndDate = typeof input?.endDate === 'string' && input.endDate.trim() ? input.endDate.trim() : null;

  if (rawStartDate && !DATE_ONLY_REGEX.test(rawStartDate)) {
    throw new ValidationError('startDate must be formatted as YYYY-MM-DD');
  }
  if (rawEndDate && !DATE_ONLY_REGEX.test(rawEndDate)) {
    throw new ValidationError('endDate must be formatted as YYYY-MM-DD');
  }
  if (rawStartDate && rawEndDate && rawEndDate < rawStartDate) {
    throw new ValidationError('End date must be on or after start date');
  }

  const startAt = rawStartDate
    ? typeof input?.startAt === 'string' && isValidIsoTimestamp(input.startAt)
      ? new Date(input.startAt).toISOString()
      : `${rawStartDate}T00:00:00.000Z`
    : null;

  const endAt = rawEndDate
    ? typeof input?.endAt === 'string' && isValidIsoTimestamp(input.endAt)
      ? new Date(input.endAt).toISOString()
      : `${rawEndDate}T23:59:59.999Z`
    : null;

  if (startAt && endAt && new Date(endAt).getTime() < new Date(startAt).getTime()) {
    throw new ValidationError('End date must be on or after start date');
  }

  return { startDate: rawStartDate, endDate: rawEndDate, startAt, endAt };
}

function parseTopPinnedEntries(rawValue?: string | null): TopPinnedEntry[] {
  if (!rawValue) return [];
  try {
    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const entries: TopPinnedEntry[] = [];

    for (const item of parsed) {
      if (typeof item === 'string') {
        const id = item.trim();
        if (id && !seen.has(id)) {
          seen.add(id);
          entries.push({ promptId: id, startDate: null, endDate: null, startAt: null, endAt: null });
        }
      } else if (item && typeof item === 'object' && typeof item.promptId === 'string') {
        const id = item.promptId.trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const startDate = typeof item.startDate === 'string' && DATE_ONLY_REGEX.test(item.startDate) ? item.startDate : null;
        const endDate = typeof item.endDate === 'string' && DATE_ONLY_REGEX.test(item.endDate) ? item.endDate : null;
        const startAt = startDate
          ? typeof item.startAt === 'string' && isValidIsoTimestamp(item.startAt)
            ? item.startAt
            : `${startDate}T00:00:00.000Z`
          : null;
        const endAt = endDate
          ? typeof item.endAt === 'string' && isValidIsoTimestamp(item.endAt)
            ? item.endAt
            : `${endDate}T23:59:59.999Z`
          : null;
        entries.push({ promptId: id, startDate, endDate, startAt, endAt });
      }
    }

    return entries;
  } catch {
    return [];
  }
}

function evaluateScheduleStatus(entry: TopPinnedEntry, nowMs: number): 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' {
  const endMs = entry.endAt ? Date.parse(entry.endAt) : entry.endDate ? Date.parse(`${entry.endDate}T23:59:59.999Z`) : NaN;
  if (!Number.isNaN(endMs) && nowMs > endMs) {
    return 'EXPIRED';
  }
  const startMs = entry.startAt ? Date.parse(entry.startAt) : entry.startDate ? Date.parse(`${entry.startDate}T00:00:00.000Z`) : NaN;
  if (!Number.isNaN(startMs) && nowMs < startMs) {
    return 'SCHEDULED';
  }
  return 'ACTIVE';
}

function toBoolean(value: string): boolean {
  return value === 'true' || value === '1';
}

export const appSettingService = {
  async list() {
    return appSettingRepository.listAll();
  },

  async getByKey(key: string) {
    const setting = await appSettingRepository.findByKey(key);
    if (!setting) throw new NotFoundError(`Setting "${key}" not found`);
    return setting;
  },

  async create(
    input: { key: string; value: string; valueType?: string; description?: string },
    adminId: string,
    ipAddress?: string,
  ) {
    const existing = await appSettingRepository.findByKey(input.key);
    if (existing) throw new ConflictError(`Setting "${input.key}" already exists`);

    const setting = await appSettingRepository.upsert(input.key, input);

    await recordAuditLog({
      adminId,
      action: AUDIT_ACTIONS.UPDATE_APP_CONFIG,
      entityType: 'AppSetting',
      entityId: input.key,
      metadata: { created: true, value: input.value },
      ipAddress,
    });

    return setting;
  },

  async update(key: string, value: string, adminId: string, ipAddress?: string) {
    const existing = await appSettingRepository.findByKey(key);
    const autoCreatedKeys = ['shuffle_enabled', 'daily_shuffle_enabled', 'shuffle_interval', 'daily_shuffle_salt', 'top_pinned_prompt_ids'];
    if (!existing && !autoCreatedKeys.includes(key) && !key.startsWith('playstore_') && !key.startsWith('iap_')) {
      throw new NotFoundError(`Setting "${key}" not found`);
    }
    const updated = await appSettingRepository.upsert(key, {
      value,
      valueType: existing?.valueType ?? (value === 'true' || value === 'false' ? 'boolean' : key.includes('json') || key.includes('data') || value.startsWith('{') || value.startsWith('[') ? 'json' : 'string'),
      description: existing?.description ?? (key === 'playstore_listing_data' ? 'Google Play Store listing metadata, descriptions, graphics, and screenshots config.' : key === 'daily_shuffle_enabled' ? 'Master toggle for daily synchronized prompt shuffling across all devices.' : key === 'daily_shuffle_salt' ? 'Dynamic seed salt for daily prompt shuffling.' : undefined),
    });

    if (key.includes('shuffle') || key.includes('top_pinned')) {
      try {
        const { clearDailyShuffleCache } = await import('@modules/prompts/daily-shuffle.service');
        clearDailyShuffleCache();
      } catch {
        // ignore if not loaded yet
      }
    }

    await recordAuditLog({
      adminId,
      action: AUDIT_ACTIONS.UPDATE_APP_CONFIG,
      entityType: 'AppSetting',
      entityId: key,
      metadata: {
        value: value.length > 1000 ? `${value.substring(0, 1000)}... [length: ${value.length}]` : value,
        created: !existing,
      },
      ipAddress,
    });

    return updated;
  },

  async reshuffleDaily(adminId: string, ipAddress?: string) {
    const salt = Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
    return this.update('daily_shuffle_salt', salt, adminId, ipAddress);
  },

  /** Reads the complete feed shuffle configuration. */
  async getShuffleConfig(): Promise<{ enabled: boolean; interval: 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY'; salt: string }> {
    const [enabledSetting, intervalSetting, saltSetting] = await Promise.all([
      appSettingRepository.findByKey('shuffle_enabled').then(s => s ?? appSettingRepository.findByKey('daily_shuffle_enabled')),
      appSettingRepository.findByKey('shuffle_interval'),
      appSettingRepository.findByKey('daily_shuffle_salt'),
    ]);

    const enabled = enabledSetting ? toBoolean(enabledSetting.value) : true;
    let interval: 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY' = 'DAILY';
    if (intervalSetting && ['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY'].includes(intervalSetting.value.toUpperCase())) {
      interval = intervalSetting.value.toUpperCase() as 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
    }
    const salt = saltSetting?.value || '';

    return { enabled, interval, salt };
  },

  /** Retrieves non-expired top pinned entries (auto-pruning any expired schedules). */
  async getTopPinnedEntries(): Promise<TopPinnedEntryWithStatus[]> {
    const setting = await appSettingRepository.findByKey('top_pinned_prompt_ids');
    const parsed = parseTopPinnedEntries(setting?.value);
    if (!parsed.length) return [];

    const nowMs = Date.now();
    const valid: TopPinnedEntryWithStatus[] = [];
    const expiredIds: string[] = [];

    for (const entry of parsed) {
      const status = evaluateScheduleStatus(entry, nowMs);
      if (status === 'EXPIRED') {
        expiredIds.push(entry.promptId);
      } else {
        valid.push({ ...entry, scheduleStatus: status });
      }
    }

    if (expiredIds.length > 0 && typeof appSettingRepository.upsert === 'function') {
      const cleanedToStore: TopPinnedEntry[] = valid.map(({ scheduleStatus: _status, ...rest }) => rest);
      try {
        await appSettingRepository.upsert('top_pinned_prompt_ids', {
          value: JSON.stringify(cleanedToStore),
          valueType: 'json',
        });
        const { clearDailyShuffleCache } = await import('@modules/prompts/daily-shuffle.service');
        clearDailyShuffleCache();
        await recordAuditLog({
          adminId: null,
          action: AUDIT_ACTIONS.UPDATE_APP_CONFIG,
          entityType: 'AppSetting',
          entityId: 'top_pinned_prompt_ids',
          metadata: { autoUnpinnedIds: expiredIds, reason: 'SCHEDULE_EXPIRED' },
        });
      } catch {
        // Best-effort cleanup; never fail read queries.
      }
    }

    return valid;
  },

  /** Retrieves ordered prompt IDs currently active in the public top-pinned feed. */
  async getTopPinnedPromptIds(): Promise<string[]> {
    const entries = await this.getTopPinnedEntries();
    return entries.filter((e) => e.scheduleStatus === 'ACTIVE').map((e) => e.promptId);
  },

  /** Saves an explicit ordered list of top pinned entries. */
  async setTopPinnedEntries(entries: TopPinnedEntry[], adminId: string, ipAddress?: string): Promise<TopPinnedEntry[]> {
    const seen = new Set<string>();
    const cleaned: TopPinnedEntry[] = [];
    for (const e of entries) {
      if (!e || typeof e.promptId !== 'string') continue;
      const id = e.promptId.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      cleaned.push({
        promptId: id,
        startDate: e.startDate ?? null,
        endDate: e.endDate ?? null,
        startAt: e.startAt ?? null,
        endAt: e.endAt ?? null,
      });
    }
    await this.update('top_pinned_prompt_ids', JSON.stringify(cleaned), adminId, ipAddress);
    return cleaned;
  },

  /** Saves an explicit ordered list of top pinned prompt IDs while preserving schedules. */
  async setTopPinnedPromptIds(ids: string[], adminId: string, ipAddress?: string): Promise<string[]> {
    const existingEntries = await this.getTopPinnedEntries();
    const entryMap = new Map(existingEntries.map(({ scheduleStatus: _status, ...e }) => [e.promptId, e]));
    const cleanedIds = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0)));
    const reordered: TopPinnedEntry[] = cleanedIds.map((id) => (
      entryMap.get(id) ?? { promptId: id, startDate: null, endDate: null, startAt: null, endAt: null }
    ));
    await this.setTopPinnedEntries(reordered, adminId, ipAddress);
    return cleanedIds;
  },

  /** Toggles a prompt ID into or out of the top pinned list (with optional date schedule). */
  async toggleTopPinnedPrompt(
    promptId: string,
    adminId: string,
    ipAddress?: string,
    schedule?: TopPinnedScheduleInput,
  ): Promise<{ pinned: boolean; pinnedIds: string[]; entries: TopPinnedEntryWithStatus[] }> {
    const current = (await this.getTopPinnedEntries()).map(({ scheduleStatus: _status, ...e }) => e);
    const exists = current.some((e) => e.promptId === promptId);
    let updated: TopPinnedEntry[];
    let pinned: boolean;

    if (exists) {
      updated = current.filter((e) => e.promptId !== promptId);
      pinned = false;
    } else {
      const normalized = normalizeScheduleInput(schedule);
      if (evaluateScheduleStatus({ promptId, ...normalized }, Date.now()) === 'EXPIRED') {
        throw new ValidationError('End date has already passed');
      }
      updated = [{ promptId, ...normalized }, ...current];
      pinned = true;
    }

    await this.setTopPinnedEntries(updated, adminId, ipAddress);
    const refreshed = await this.getTopPinnedEntries();
    return { pinned, pinnedIds: refreshed.map((e) => e.promptId), entries: refreshed };
  },

  /** Updates the Start/End date schedule of an already-pinned prompt without changing its position. */
  async updateTopPinnedSchedule(
    promptId: string,
    schedule: TopPinnedScheduleInput,
    adminId: string,
    ipAddress?: string,
  ): Promise<{ entry: TopPinnedEntryWithStatus; entries: TopPinnedEntryWithStatus[] }> {
    const current = (await this.getTopPinnedEntries()).map(({ scheduleStatus: _status, ...e }) => e);
    const idx = current.findIndex((e) => e.promptId === promptId);
    if (idx === -1) {
      throw new NotFoundError('Prompt is not currently in Top Pinned Showcase');
    }

    const normalized = normalizeScheduleInput(schedule);
    if (evaluateScheduleStatus({ promptId, ...normalized }, Date.now()) === 'EXPIRED') {
      throw new ValidationError('End date has already passed');
    }

    const next = [...current];
    next[idx] = { promptId, ...normalized };
    await this.setTopPinnedEntries(next, adminId, ipAddress);

    const refreshed = await this.getTopPinnedEntries();
    const updatedEntry = refreshed.find((e) => e.promptId === promptId) ?? {
      promptId,
      ...normalized,
      scheduleStatus: 'ACTIVE',
    };
    return { entry: updatedEntry, entries: refreshed };
  },

  /** Cheap single-flag reader — used by the video-visibility gate, which only needs one key. */
  async getBoolean(key: string, fallback = false): Promise<boolean> {
    const setting = await appSettingRepository.findByKey(key);
    if (!setting) return fallback;
    return toBoolean(setting.value);
  },

  /**
   * Builds the combined public config response (Section 59: video
   * settings, feature flags, and general app settings in one call) from a
   * single query rather than one round-trip per key.
   */
  async getPublicConfig() {
    const settings = await appSettingRepository.listAll();
    const map = new Map(settings.map((s) => [s.key, s.value]));
    const get = (key: string, fallback = ''): string => map.get(key) ?? fallback;
    const getBool = (key: string, fallback = false): boolean => (map.has(key) ? toBoolean(map.get(key)!) : fallback);

    const isShuffleEnabled = map.has('shuffle_enabled')
      ? toBoolean(map.get('shuffle_enabled')!)
      : getBool('daily_shuffle_enabled', true);
    const shuffleInterval = map.get('shuffle_interval') ?? 'DAILY';

    return {
      appName: get('app_name', 'Viral AI Photo Prompt'),
      supportEmail: get('support_email'),
      privacyPolicyUrl: get('privacy_policy_url'),
      termsUrl: get('terms_url'),
      aboutText: get('about_text'),
      featureFlags: {
        shuffleEnabled: isShuffleEnabled,
        shuffleInterval,
        dailyShuffleEnabled: isShuffleEnabled,
        videoEnabled: getBool('video_enabled', true),
        searchEnabled: getBool('search_enabled', true),
        historyEnabled: getBool('history_enabled', true),
        favoritesEnabled: getBool('favorites_enabled', true),
        sharingEnabled: getBool('sharing_enabled', true),
        trendingEnabled: getBool('trending_enabled', true),
        notificationsEnabled: getBool('notifications_enabled', false),
        adsEnabled: getBool('ads_enabled', false),
      },
      shuffle: {
        enabled: isShuffleEnabled,
        interval: shuffleInterval,
      },
      video: {
        globalEnabled: getBool('video_enabled', true),
      },
      maintenance: {
        enabled: getBool('maintenance_mode', false),
        message: get('maintenance_message', 'We are currently updating the application.'),
      },
      // Full per-ad-type configuration (Section 24) ships in Phase 8 — this
      // reflects only the master kill switch until the AdConfig table exists.
      ads: {
        enabled: getBool('ads_enabled', false),
      },
      purchase: {
        sku: get('iap_sku', 'ai_prompt'),
        price: parseFloat(get('iap_price', '4.99')) || 4.99,
        originalPrice: parseFloat(get('iap_original_price', '9.99')) || 9.99,
        discount: get('iap_discount', '50% OFF'),
        currency: get('iap_currency', 'USD'),
        title: get('iap_title', 'Viral AI Prompt Pro Lifetime'),
        enabled: getBool('iap_enabled', true),
      },
    };
  },
};

export default appSettingService;
