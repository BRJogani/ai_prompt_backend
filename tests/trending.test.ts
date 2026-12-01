const mockFindManyPrompts = jest.fn();
const mockUpdatePrompt = jest.fn();
const mockFindManyEvents = jest.fn();

jest.mock('@config/database', () => ({
  prisma: {
    prompt: {
      findMany: mockFindManyPrompts,
      update: mockUpdatePrompt,
    },
    analyticsEvent: {
      findMany: mockFindManyEvents,
    },
  },
}));

// eslint-disable-next-line import/first
import { computeTrendingScore, recalculateTrendingScores } from '../src/jobs/recalculateTrending.job';

describe('computeTrendingScore', () => {
  it('returns 0 for a prompt with no publishedAt', () => {
    const score = computeTrendingScore({
      viewCount: 100,
      favoriteCount: 10,
      copyCount: 5,
      shareCount: 2,
      publishedAt: null,
    });
    expect(score).toBe(0);
  });

  it('weights views*1 + favorites*3 + copies*4 + shares*5 plus initial freshness boost', () => {
    const now = new Date();
    const score = computeTrendingScore({
      viewCount: 100,
      favoriteCount: 10,
      copyCount: 5,
      shareCount: 2,
      publishedAt: now,
    });
    // raw = 100 + 10*3 + 5*4 + 2*5 = 160; freshness boost = +10 -> ~170
    expect(score).toBeCloseTo(170, 0);
  });

  it('decays lifetime baseline by half after one half-life (7 days)', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

    const scoreAt3d = computeTrendingScore({
      viewCount: 100,
      favoriteCount: 0,
      copyCount: 0,
      shareCount: 0,
      publishedAt: threeDaysAgo,
    });
    const scoreAt10d = computeTrendingScore({
      viewCount: 100,
      favoriteCount: 0,
      copyCount: 0,
      shareCount: 0,
      publishedAt: tenDaysAgo,
    });

    expect(scoreAt10d).toBeCloseTo(scoreAt3d / 2, 0);
  });

  it('boosts older prompts when they receive recent 24h engagement', () => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const staleOld = computeTrendingScore({
      viewCount: 500,
      favoriteCount: 10,
      copyCount: 10,
      shareCount: 0,
      publishedAt: thirtyDaysAgo,
    });
    const viralOld = computeTrendingScore({
      viewCount: 500,
      favoriteCount: 10,
      copyCount: 10,
      shareCount: 0,
      publishedAt: thirtyDaysAgo,
      recent24h: { viewCount: 10, copyCount: 20, favoriteCount: 5, shareCount: 2 },
    });

    // 24h weighted = (10 + 15 + 80 + 10) * 1.5 = +172.5
    expect(viralOld - staleOld).toBeCloseTo(172.5, 1);
  });

  it('boosts admin-curated isTrending prompts and gives new prompts a cold-start score', () => {
    const now = new Date();
    const coldStart = computeTrendingScore({
      viewCount: 0,
      favoriteCount: 0,
      copyCount: 0,
      shareCount: 0,
      publishedAt: now,
    });
    expect(coldStart).toBeCloseTo(10, 0);

    const curated = computeTrendingScore({
      viewCount: 0,
      favoriteCount: 0,
      copyCount: 0,
      shareCount: 0,
      publishedAt: now,
      isTrending: true,
    });
    expect(curated).toBeGreaterThan(coldStart + 50);
  });

  it('never fails on future-dated publishedAt (clock skew safety)', () => {
    const future = new Date(Date.now() + 1000 * 60 * 60);
    const score = computeTrendingScore({
      viewCount: 10,
      favoriteCount: 0,
      copyCount: 0,
      shareCount: 0,
      publishedAt: future,
    });
    expect(score).toBeCloseTo(20, 0);
  });
});

describe('recalculateTrendingScores', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deduplicates repeat same-user daily actions and skips unchanged prompt scores', async () => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const now = new Date();

    const unchangedScore = computeTrendingScore({
      viewCount: 0,
      favoriteCount: 0,
      copyCount: 0,
      shareCount: 0,
      publishedAt: thirtyDaysAgo,
    });

    mockFindManyPrompts.mockResolvedValue([
      {
        id: 'p_unchanged',
        isTrending: false,
        viewCount: 0,
        favoriteCount: 0,
        copyCount: 0,
        shareCount: 0,
        trendingScore: unchangedScore,
        publishedAt: thirtyDaysAgo,
      },
      {
        id: 'p_viral',
        isTrending: false,
        viewCount: 10,
        favoriteCount: 0,
        copyCount: 5,
        shareCount: 0,
        trendingScore: 0,
        publishedAt: thirtyDaysAgo,
      },
    ]);

    // User u1 tapped copy 3 times today -> should count only once for 24h velocity
    mockFindManyEvents.mockResolvedValue([
      { id: 'e1', promptId: 'p_viral', userId: 'u1', eventType: 'PROMPT_COPY', createdAt: now },
      { id: 'e2', promptId: 'p_viral', userId: 'u1', eventType: 'PROMPT_COPY', createdAt: now },
      { id: 'e3', promptId: 'p_viral', userId: 'u1', eventType: 'PROMPT_COPY', createdAt: now },
      { id: 'e4', promptId: 'p_viral', userId: 'u2', eventType: 'PROMPT_COPY', createdAt: now },
    ]);
    mockUpdatePrompt.mockResolvedValue({});

    const result = await recalculateTrendingScores();
    expect(result.updated).toBe(1);
    expect(mockUpdatePrompt).toHaveBeenCalledTimes(1);
    const updatedCall = mockUpdatePrompt.mock.calls[0][0];
    expect(updatedCall.where.id).toBe('p_viral');
    // 2 unique copies today * weight 4 * recency 1.5 = +12 plus decayed lifetime
    expect(updatedCall.data.trendingScore).toBeGreaterThan(12);
  });
});
