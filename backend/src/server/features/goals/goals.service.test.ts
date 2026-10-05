import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalSettings } from './goals.days';
import { GoalError } from './goals.errors';
import type { GoalsRepository } from './goals.repository';
import { createGoalsService, goalsService } from './goals.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const settings: GoalSettings = {
  today: '2026-10-07',
  timeZone: 'Europe/London',
  dailyTarget: 500,
  weeklyTarget: null,
};

function fakeRepository() {
  return {
    settings: vi.fn<GoalsRepository['settings']>(),
    days: vi.fn<GoalsRepository['days']>(),
    streak: vi.fn<GoalsRepository['streak']>(),
    updateTargets: vi.fn<GoalsRepository['updateTargets']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<GoalError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(GoalError);
    return error as GoalError;
  }
  throw new Error('expected the call to fail');
}

describe('goals service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let service: ReturnType<typeof createGoalsService>;

  beforeEach(() => {
    repo = fakeRepository();
    service = createGoalsService(repo);
    repo.settings.mockResolvedValue(settings);
    repo.days.mockResolvedValue([
      { day: '2026-10-06', words: 700 },
      { day: '2026-10-07', words: 300 },
    ]);
    repo.streak.mockResolvedValue(1);
  });

  it('asks for the thirty days ending today, and the streak at the daily target', async () => {
    const goals = await service.get(ACCOUNT);
    expect(repo.settings).toHaveBeenCalledWith(ACCOUNT);
    expect(repo.days).toHaveBeenCalledWith(ACCOUNT, '2026-09-08', '2026-10-07');
    expect(repo.streak).toHaveBeenCalledWith(ACCOUNT, '2026-10-07', 500);
    expect(goals).toMatchObject({
      today: '2026-10-07',
      todayWords: 300,
      weekStart: '2026-10-05',
      weekWords: 1000,
      streak: 1,
      dailyTarget: 500,
      weeklyTarget: null,
    });
    expect(goals.days).toHaveLength(30);
  });

  it('counts a streak from one word while there is no daily target', async () => {
    repo.settings.mockResolvedValue({ ...settings, dailyTarget: null });
    await service.get(ACCOUNT);
    expect(repo.streak).toHaveBeenCalledWith(ACCOUNT, '2026-10-07', 1);
  });

  it('says no such account when there is none, without reading days', async () => {
    repo.settings.mockResolvedValue(null);
    const error = await failure(service.get(ACCOUNT));
    expect(error.code).toBe('not_found');
    expect(repo.days).not.toHaveBeenCalled();
  });

  it('validates the targets, saves them, and answers with the whole picture', async () => {
    repo.updateTargets.mockResolvedValue(true);
    const goals = await service.update(ACCOUNT, { dailyTarget: 750, weeklyTarget: null });
    expect(repo.updateTargets).toHaveBeenCalledWith(ACCOUNT, { dailyTarget: 750, weeklyTarget: null });
    expect(goals.todayWords).toBe(300);
    expect(repo.settings).toHaveBeenCalledTimes(1);
  });

  it('refuses bad targets with the issues named, without touching the database', async () => {
    const bad = await failure(service.update(ACCOUNT, { dailyTarget: 0, weeklyTarget: 'lots' }));
    expect(bad.code).toBe('invalid');
    expect(bad.message).toBe('Those targets cannot be saved as they are.');
    expect(bad.issues.map((issue) => issue.path)).toEqual(['dailyTarget', 'weeklyTarget']);
    expect((await failure(service.update(ACCOUNT, {}))).issues).toEqual([
      { path: '', message: 'Nothing to change.' },
    ]);
    expect((await failure(service.update(ACCOUNT, '500'))).code).toBe('invalid');
    expect(repo.updateTargets).not.toHaveBeenCalled();
  });

  it('says no such account when nothing was updated', async () => {
    repo.updateTargets.mockResolvedValue(false);
    expect((await failure(service.update(ACCOUNT, { dailyTarget: 1 }))).code).toBe('not_found');
    expect(repo.settings).not.toHaveBeenCalled();
  });

  it('builds the default service once, on first use', () => {
    const first = goalsService();
    expect(goalsService()).toBe(first);
    expect(typeof first.get).toBe('function');
  });
});
