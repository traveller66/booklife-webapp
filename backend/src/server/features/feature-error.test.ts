import { describe, expect, it } from 'vitest';
import { FeatureError } from './feature-error';
import { StoryError } from './stories/stories.errors';

describe('FeatureError', () => {
  it('carries a code, a message and an empty issue list by default', () => {
    const error = new FeatureError('not_found', 'Nothing here.');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('FeatureError');
    expect(error.code).toBe('not_found');
    expect(error.message).toBe('Nothing here.');
    expect(error.issues).toEqual([]);
  });

  it('keeps the issues it is given', () => {
    const issues = [{ path: 'title', message: 'A story needs a title.' }];
    expect(new FeatureError('invalid', 'Cannot save.', issues).issues).toBe(issues);
  });

  it('is the base of every feature’s own error, so one route helper handles them all', () => {
    const story = new StoryError('world_not_found', 'That world does not exist.');
    expect(story).toBeInstanceOf(FeatureError);
    expect(story).toBeInstanceOf(StoryError);
    expect(story.name).toBe('StoryError');
    expect(story.code).toBe('world_not_found');
  });
});
