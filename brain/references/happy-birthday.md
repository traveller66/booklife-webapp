# Happy Birthday to You

The tune the birthday greeting plays (`frontend/src/lib/fanfare.ts`, step
35): the melody as notes, made by oscillators on the page. No recording and
no lyrics ship; the words on the card are Rick's own.

| | |
| --- | --- |
| **What is used** | The melody only, as semitones and beats in `HAPPY_BIRTHDAY`; no lyrics, no recording, no sheet music |
| **United States** | Public domain. Judge George H. King ruled in September 2015 that Warner/Chappell's copyright did not cover the song, and in June 2016 approved the settlement that placed the song in the public domain and repaid $14 million in royalties. _Checked 2026-11-03, read from news reports of the ruling and the settlement: [CBS News](https://www.cbsnews.com/news/happy-birthday-song-officially-recognized-in-public-domain/), [NBC Los Angeles](https://www.nbclosangeles.com/news/national-international/happy-birthday-lawsuit-settlement-public-domain/116048/), [Digital Music News](https://www.digitalmusicnews.com/2016/06/28/happy-birthday-officially-public-domain-judge-rules/)._ |
| **United Kingdom and the EU** | Public domain. The melody is Mildred J. Hill's (died 1916) and the song's words Patty S. Hill's (died 1946); the term is the author's life plus seventy years, so the last of it ran out at the end of 2016. _Inferred 2026-11-03 from the term and the sisters' dates; not read from a ruling. A news report says the same (public domain in the UK and Europe from 2017) but the page was not a reliable one, so the inference is what this rests on._ |
| **Source of the notes** | Written out from the melody as everyone sings it, in C: G G A G C B · G G A G D C · G G G E C B A · F F E C D C. _Checked 2026-11-03 by ear against the published tune; `fanfare.test.ts` holds the notes to that shape._ |

## Why this one

Rick asked for noise with the pop-up. A tune anyone would know, free to
use, and short enough to make from a few oscillators without an audio file:
nothing to ship, nothing to fetch, nothing the site's policy would refuse.

## If it is ever replaced

Only `frontend/src/lib/fanfare.ts` holds the notes; `fanfare.test.ts`
checks their count, their beats and the first and last of them, so another
tune means changing that test with it.
