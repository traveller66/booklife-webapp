# goals

The writing habit: how many words the writer adds each day, against a
daily and a weekly target, with a streak and the last thirty days. The
record is kept by Postgres, not by this folder: V7's trigger on `scenes`
adds each save's new words to the writer's day in `writing_days`, so no
code path that writes a scene can forget to count. This folder reads the
days back and sets the targets.

| File                  | Holds                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `goals.schemas.ts`    | the shape of a target change (whole words, daily 1 to 100 000, weekly 1 to 700 000, or null); V7's limits           |
| `goals.days.ts`       | pure: days as `YYYY-MM-DD`, weeks from Monday, the thirty days with the gaps filled, the page's numbers             |
| `goals.repository.ts` | four static, parameterised queries: the settings with today in the writer's zone, the days, the streak, the targets |
| `goals.service.ts`    | validates, reads the settings, then the days and the streak together, throws `GoalError`                            |
| `goals.errors.ts`     | `invalid`, `not_found`, on the shared `FeatureError` base                                                           |

Route: `src/app/api/goals/route.ts` (`GET` the picture, `PATCH` the
targets, answered with the picture). The targets and the time zone live on
`accounts`; the zone is set through `PATCH /api/account`.

The rules, decided with Rick (2026-10-05): only words added count; goals
belong to the writer, not to a story; a day is the writer's local day;
weeks run Monday to Sunday; a streak is days in a row at the daily target
(one word while there is none), and it is still alive until a whole day
passes without it; the history starts the day V7 ran.

**Status:** phase 2, step 16 (2026-10-05).
