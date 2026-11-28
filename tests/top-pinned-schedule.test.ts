const settingsMap = new Map<string, any>();
const auditLogs: any[] = [];

jest.mock('@config/database', () => ({
  prisma: {
    appSetting: {
      findUnique: jest.fn(({ where }: any) => Promise.resolve(settingsMap.get(where.key) ?? null)),
      findMany: jest.fn(() => Promise.resolve([...settingsMap.values()])),
      upsert: jest.fn(({ where, create, update }: any) => {
        const existing = settingsMap.get(where.key);
        const record = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: `set_${where.key}`, ...create, createdAt: new Date(), updatedAt: new Date() };
        settingsMap.set(where.key, record);
        return Promise.resolve(record);
      }),
    },
    auditLog: {
      create: jest.fn(({ data }: any) => {
        auditLogs.push(data);
        return Promise.resolve({ id: `audit_${auditLogs.length}`, ...data });
      }),
    },
  },
}));

import { appSettingService } from '../src/modules/app-config/app-setting.service';

describe('Top Pinned Showcase Date Scheduling', () => {
  beforeEach(() => {
    settingsMap.clear();
    auditLogs.length = 0;
  });

  it('keeps backward compatibility with legacy string ID arrays (permanent pins)', async () => {
    settingsMap.set('top_pinned_prompt_ids', {
      key: 'top_pinned_prompt_ids',
      value: JSON.stringify(['p1', 'p2']),
      valueType: 'json',
    });

    const entries = await appSettingService.getTopPinnedEntries();
    const activeIds = await appSettingService.getTopPinnedPromptIds();

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ promptId: 'p1', startDate: null, endDate: null, scheduleStatus: 'ACTIVE' });
    expect(activeIds).toEqual(['p1', 'p2']);
  });

  it('auto-unpins expired entries while keeping future scheduled and permanent entries', async () => {
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const futureStart = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
    const futureEnd = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

    settingsMap.set('top_pinned_prompt_ids', {
      key: 'top_pinned_prompt_ids',
      value: JSON.stringify([
        { promptId: 'expired_1', startDate: null, endDate: yesterday, startAt: null, endAt: new Date(Date.now() - 3600_000).toISOString() },
        { promptId: 'active_1', startDate: null, endDate: tomorrow, startAt: null, endAt: new Date(Date.now() + 3600_000).toISOString() },
        { promptId: 'upcoming_1', startDate: futureStart, endDate: futureEnd, startAt: new Date(Date.now() + 3600_000).toISOString(), endAt: new Date(Date.now() + 5 * 86400_000).toISOString() },
        { promptId: 'permanent_1', startDate: null, endDate: null, startAt: null, endAt: null },
      ]),
      valueType: 'json',
    });

    const entries = await appSettingService.getTopPinnedEntries();
    const activeIds = await appSettingService.getTopPinnedPromptIds();

    expect(entries.map((e) => [e.promptId, e.scheduleStatus])).toEqual([
      ['active_1', 'ACTIVE'],
      ['upcoming_1', 'SCHEDULED'],
      ['permanent_1', 'ACTIVE'],
    ]);
    expect(activeIds).toEqual(['active_1', 'permanent_1']);

    const stored = JSON.parse(settingsMap.get('top_pinned_prompt_ids').value);
    expect(stored.map((e: any) => e.promptId)).toEqual(['active_1', 'upcoming_1', 'permanent_1']);
    expect(auditLogs.some((a) => Array.isArray(a.metadata?.autoUnpinnedIds) && a.metadata.autoUnpinnedIds.includes('expired_1'))).toBe(true);
  });

  it('preserves existing schedules when reordering pinned IDs and allows updating schedules', async () => {
    const startDate = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const endDate = new Date(Date.now() + 4 * 86400_000).toISOString().slice(0, 10);

    await appSettingService.toggleTopPinnedPrompt('p1', 'admin_1', '127.0.0.1');
    await appSettingService.toggleTopPinnedPrompt('p2', 'admin_1', '127.0.0.1', { startDate, endDate });

    await appSettingService.setTopPinnedPromptIds(['p1', 'p2'], 'admin_1', '127.0.0.1');

    let entries = await appSettingService.getTopPinnedEntries();
    expect(entries.map((e) => e.promptId)).toEqual(['p1', 'p2']);
    expect(entries[1]).toMatchObject({ promptId: 'p2', startDate, endDate, scheduleStatus: 'SCHEDULED' });

    await appSettingService.updateTopPinnedSchedule('p2', { startDate: null, endDate: null }, 'admin_1', '127.0.0.1');
    entries = await appSettingService.getTopPinnedEntries();
    expect(entries[1]).toMatchObject({ promptId: 'p2', startDate: null, endDate: null, scheduleStatus: 'ACTIVE' });
  });

  it('rejects schedules where endDate is before startDate', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const later = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);

    await expect(
      appSettingService.toggleTopPinnedPrompt('p_invalid', 'admin_1', '127.0.0.1', {
        startDate: later,
        endDate: today,
      }),
    ).rejects.toThrow('End date must be on or after start date');
  });
});
