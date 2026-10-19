# auth

Signing in, for the owner and a few family members (step 23). Email and
password are kept by BookLife itself; nothing goes to a sign-in service.
The first person to register claims the seeded writer, and the work in it,
and becomes the owner; after that, joining takes an invite link the owner
makes on the Family page (`../family`). A forgotten password is a reset
link from the owner. No email is ever sent.

A session is a random token in an `HttpOnly`, `SameSite=Lax` cookie for
`/api` (`Secure` in production), thirty days; only its SHA-256 is stored.
Invite and reset codes are the same: random, sent by hand, stored hashed,
used once within seven days. Passwords are hashed with Node's own scrypt
(N 2^15, r 8, p 1; the cost travels in each hash). A wrong email and a
wrong password get the same words, in the same time (a dummy hash).

| File                 | Holds                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------- |
| `auth.secrets.ts`    | tokens, their digest, scrypt hashing and checking (bounded costs only)                                    |
| `auth.schemas.ts`    | register, login, reset, an invite's lookup and making: emails trimmed and lowercased, passwords 10 to 200 |
| `auth.repository.ts` | the claim, joining with an invite and a reset each one statement; sessions; refusals translated by name   |
| `auth.service.ts`    | register (claim or join), sign in and out, reset, what a link is for, whose session a token is            |
| `auth.errors.ts`     | `invalid`, `unauthenticated` (401), `forbidden` (403), `not_found`, `invite_needed`, `email_taken`        |

`src/server/auth/current-account.ts`'s `authenticate()` is what every
other route calls first: the account a request's session belongs to, or a
401 before anything is read. Routes: `src/app/api/auth/session` (`GET`, open),
`register`, `login`, `logout`, `reset`, `invite` (`POST`). The proxy allows
ten sign-in attempts a minute per address.

**Status:** step 23 (2026-10-05).

**Housekeeping rides on a sign-in** (step 33): a successful sign-in deletes
sessions that have ended and invites used or run out more than a week ago
(`deleteExpiredSessions`, `deleteSpentInvites`). Nothing runs on a clock,
so nothing wakes the database by itself.
