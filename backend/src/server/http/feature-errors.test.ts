import { afterEach, describe, expect, it, vi } from 'vitest';
import { CharacterError } from '@/server/features/characters/characters.errors';
import { FeatureError } from '@/server/features/feature-error';
import { StoryError } from '@/server/features/stories/stories.errors';
import { respondToError } from './feature-errors';
import { SECURITY_HEADERS } from './security-headers';

describe('respondToError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps not_found to 404 with the service’s message', async () => {
    const response = respondToError(new StoryError('not_found', 'No such story.'), 'fallback');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'No such story.' });
  });

  it('maps unauthenticated to 401 and forbidden to 403, with the message and no issues', async () => {
    const signedOut = respondToError(
      new FeatureError('unauthenticated', 'Sign in to use the workshop.'),
      'x',
    );
    expect(signedOut.status).toBe(401);
    expect(await signedOut.json()).toEqual({ error: 'Sign in to use the workshop.' });
    const notYours = respondToError(new FeatureError('forbidden', 'Only the owner.'), 'x');
    expect(notYours.status).toBe(403);
    expect(await notYours.json()).toEqual({ error: 'Only the owner.' });
  });

  it('maps invalid and world_not_found to 400 with the issues', async () => {
    const issues = [{ path: 'title', message: 'A story needs a title.' }];
    const invalid = respondToError(new StoryError('invalid', 'Cannot save.', issues), 'fallback');
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'Cannot save.', issues });
    const world = respondToError(new StoryError('world_not_found', 'That world does not exist.'), 'fallback');
    expect(world.status).toBe(400);
    expect(await world.json()).toEqual({ error: 'That world does not exist.', issues: [] });
  });

  it('handles every feature’s error through the shared base, not just stories', async () => {
    const missing = respondToError(new CharacterError('not_found', 'No such character.'), 'fallback');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'No such character.' });
    const issues = [{ path: 'name', message: 'A character needs a name.' }];
    const invalid = respondToError(new CharacterError('invalid', 'Cannot save.', issues), 'fallback');
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'Cannot save.', issues });
    const bare = respondToError(new FeatureError('something_else', 'Refused.'), 'fallback');
    expect(bare.status).toBe(400);
    expect(await bare.json()).toEqual({ error: 'Refused.', issues: [] });
  });

  it('logs anything else in full and answers 500 with nothing from inside', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('connect ECONNREFUSED 127.0.0.1:5434 at /srv/app/pool.ts');
    const response = respondToError(error, 'Could not save the story.');
    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith('Could not save the story.', error);
    // NODE_ENV is "test" here, so the real message is allowed through; production is covered in responses.test.ts.
    expect(((await response.json()) as { error: string }).error).toContain('ECONNREFUSED');
  });

  it('carries every security header, whatever the error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const error of [
      new StoryError('not_found', 'x'),
      new StoryError('invalid', 'x'),
      new Error('x'),
      'a string',
    ]) {
      const response = respondToError(error, 'fallback');
      for (const [name, value] of Object.entries(SECURITY_HEADERS))
        expect(response.headers.get(name)).toBe(value);
    }
  });
});
