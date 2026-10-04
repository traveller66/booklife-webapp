import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { currentAccountId, LOCAL_ACCOUNT_ID } from './current-account';

describe('currentAccountId', () => {
  it('is the local writer, always, until sign-in exists', () => {
    expect(currentAccountId()).toBe(LOCAL_ACCOUNT_ID);
    expect(currentAccountId()).toBe(currentAccountId());
  });

  it('is a well-formed UUID', () => {
    expect(LOCAL_ACCOUNT_ID).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('is the very id V1 seeded, so the two can never drift apart', () => {
    const v1 = readFileSync(join(__dirname, '../../../db/migration/V1__init.sql'), 'utf8');
    expect(v1.replace(/\s+/g, ' ')).toContain(
      `INSERT INTO accounts (id, display_name) VALUES ('${LOCAL_ACCOUNT_ID}', 'Local writer')`,
    );
  });
});
