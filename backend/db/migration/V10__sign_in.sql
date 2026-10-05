-- V10__sign_in.sql · Sign-in, for the owner and a few family members.
--
-- Until now every request was the seeded writer's. From here a request
-- belongs to whoever signed in, and each person's work stays their own,
-- which every table has been ready for since V1 (every row carries
-- account_id, and every link between rows carries it too).
--   * An account that can sign in has an email (trimmed, lowercased, one
--     per account) and a password hash (scrypt, in BookLife's own format);
--     both or neither. The seeded writer has neither until the first person
--     to register claims it, and with it the work already done.
--   * One account at most is the owner: the one who claimed the seeded
--     writer. Only the owner invites family members and makes reset links.
--   * A session is a random token the browser keeps in a cookie; only its
--     SHA-256 is stored, so a copy of this table signs no one in. It ends
--     when it expires, when its person signs out, or when their password is
--     reset.
--   * An invite is a one-time code the owner sends by hand: 'join' makes a
--     new account, 'reset' sets a new password for an existing one. Only its
--     SHA-256 is stored; it can be used once, before it expires. Invites are
--     the one place one account's row names another account: a reset link is
--     the owner's, for a family member, by design.

ALTER TABLE accounts
  ADD COLUMN email              TEXT,
  ADD COLUMN password_hash      TEXT,
  ADD COLUMN is_owner           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN last_signed_in_at  TIMESTAMPTZ,
  ADD CONSTRAINT accounts_email_check CHECK (
    email IS NULL OR (
      char_length(email) BETWEEN 3 AND 254
      AND email = lower(btrim(email))
      AND email ~ '^[^@\s]+@[^@\s]+$'
    )
  ),
  ADD CONSTRAINT accounts_password_hash_check CHECK (
    password_hash IS NULL OR password_hash ~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]{16,}\$[A-Za-z0-9_-]{32,}$'
  ),
  ADD CONSTRAINT accounts_can_sign_in_check CHECK ((email IS NULL) = (password_hash IS NULL)),
  ADD CONSTRAINT accounts_owner_signs_in_check CHECK (NOT is_owner OR email IS NOT NULL),
  ADD CONSTRAINT accounts_email_key UNIQUE (email);

-- One owner at most.
CREATE UNIQUE INDEX accounts_one_owner_idx ON accounts (is_owner) WHERE is_owner;

-- ---------------------------------------------------------------- sessions

CREATE TABLE sessions (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  -- SHA-256 of the cookie's token, in hex; the token itself is never stored.
  token_hash  TEXT        NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sessions_token_hash_key UNIQUE (token_hash),
  CONSTRAINT sessions_expires_check CHECK (expires_at > created_at)
);

CREATE INDEX sessions_account_idx ON sessions (account_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TRIGGER sessions_set_updated_at
  BEFORE UPDATE ON sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- invites

CREATE TABLE invites (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The owner who made it.
  account_id     UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  purpose        TEXT        NOT NULL CHECK (purpose IN ('join', 'reset')),
  -- Whose password a reset link sets; none for a join link.
  for_account_id UUID        REFERENCES accounts (id) ON DELETE CASCADE,
  -- A word for the owner's list: who it is for ("Mum").
  note           TEXT        NOT NULL DEFAULT '' CHECK (char_length(note) <= 80),
  code_hash      TEXT        NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at     TIMESTAMPTZ NOT NULL,
  used_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT invites_code_hash_key UNIQUE (code_hash),
  CONSTRAINT invites_for_check CHECK ((purpose = 'reset') = (for_account_id IS NOT NULL)),
  CONSTRAINT invites_expires_check CHECK (expires_at > created_at)
);

CREATE INDEX invites_account_idx ON invites (account_id, created_at DESC);
CREATE INDEX invites_for_account_idx ON invites (for_account_id);

CREATE TRIGGER invites_set_updated_at
  BEFORE UPDATE ON invites
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
