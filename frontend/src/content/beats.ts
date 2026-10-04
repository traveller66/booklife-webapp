/**
 * The beat sheet: fifteen turns a three-act story takes, with where each
 * usually falls in the book, what it is for, and an example from a novel
 * old enough to belong to everyone. The names are the ones writers have
 * used for decades; the explanations and examples are written for BookLife.
 * The keys match the server's list (V5). Change the words here, and nowhere
 * else.
 */

export type Act = 1 | 2 | 3;

export type BeatKey =
  | 'opening_image'
  | 'theme_stated'
  | 'setup'
  | 'catalyst'
  | 'debate'
  | 'break_into_two'
  | 'b_story'
  | 'fun_and_games'
  | 'midpoint'
  | 'bad_guys_close_in'
  | 'all_is_lost'
  | 'dark_night_of_the_soul'
  | 'break_into_three'
  | 'finale'
  | 'final_image';

export interface Beat {
  key: BeatKey;
  act: Act;
  name: string;
  /** Where the beat usually falls, as a share of the whole book, 0 to 100. */
  place: { from: number; to: number };
  /** What the beat is for, in a few sentences. */
  explanation: string;
  /** The beat in a novel everyone may read. */
  example: string;
  /** The question to answer about your own story. */
  question: string;
}

export const acts: Record<Act, { name: string; intro: string }> = {
  1: {
    name: 'Act one · The world as it is',
    intro:
      'The first quarter: who this is, what they want, and the moment that will not let them stay as they are.',
  },
  2: {
    name: 'Act two · The world turned over',
    intro:
      'The long middle: a new situation, its pleasures and its price, a turn at the centre, and the fall that follows.',
  },
  3: {
    name: 'Act three · The world remade',
    intro:
      'The last fifth: the lesson understood, the final test, and a last look that shows what has changed.',
  },
};

export const beats: Beat[] = [
  {
    key: 'opening_image',
    act: 1,
    name: 'Opening image',
    place: { from: 0, to: 1 },
    explanation:
      'The first picture the reader sees: a snapshot of the hero and their world before anything changes. It sets the tone and, quietly, shows the flaw or the lack the story will work on. The final image will answer it.',
    example:
      'A Christmas Carol opens on Scrooge at his counting-house on a bitter Christmas Eve, refusing coal to his clerk and charity to the collectors. Everything the book will change is in that first scene.',
    question: 'What single scene shows your hero as they are now, flaw and all?',
  },
  {
    key: 'theme_stated',
    act: 1,
    name: 'Theme stated',
    place: { from: 1, to: 5 },
    explanation:
      'Early on, someone says what the story is really about, usually in passing and usually to the hero, who does not yet understand it. It is a seed, not a sermon; the ending proves it true.',
    example:
      'Scrooge’s nephew Fred, turned away at the door, says Christmas has done him good and will do him good, and that he will keep his Christmas humour to the last. Scrooge scoffs. The whole book is that sentence coming true for Scrooge.',
    question:
      'What truth will your hero have to learn, and who says it out loud before they are ready to hear it?',
  },
  {
    key: 'setup',
    act: 1,
    name: 'Setup',
    place: { from: 1, to: 10 },
    explanation:
      'The hero’s ordinary life, shown in enough scenes to make the reader care: home, work, the people around them, what they want and what stands in the way. Everything that will matter later is planted here, lightly.',
    example:
      'The first chapters of Pride and Prejudice give us the Bennet household, five daughters and an entailed estate, a mother bent on marrying them off, and Elizabeth’s quick judgement, before Darcy has said a word to her.',
    question:
      'What does the reader need to know about the hero’s life, and about what they lack, before it changes?',
  },
  {
    key: 'catalyst',
    act: 1,
    name: 'Catalyst',
    place: { from: 10, to: 12 },
    explanation:
      'The event that breaks the ordinary world open: a letter, a death, an arrival, an offer. It happens to the hero rather than being chosen by them, and after it nothing can go back to how it was.',
    example:
      'In The Wonderful Wizard of Oz the cyclone lifts the farmhouse, with Dorothy inside it, and sets it down in a country she has never heard of. She did not choose to go; now she has to find a way home.',
    question: 'What happens, around a tenth of the way in, that makes the old life impossible?',
  },
  {
    key: 'debate',
    act: 1,
    name: 'Debate',
    place: { from: 12, to: 25 },
    explanation:
      'The hero hesitates. Should they go, can they do this, what will it cost? The debate can be an argument with others or a struggle inside, and it is where the reader learns how much is at stake. It ends with a decision.',
    example:
      'Jim Hawkins, in Treasure Island, has the map and knows what it is worth, but the voyage means leaving his widowed mother and the inn, and the squire’s loose tongue has already drawn dangerous men. The chapters before the Hispaniola sails are the weighing of it.',
    question: 'What makes your hero pause before they commit, and what finally decides them?',
  },
  {
    key: 'break_into_two',
    act: 1,
    name: 'Break into two',
    place: { from: 20, to: 25 },
    explanation:
      'The hero chooses, and steps into a new world: a journey, a job, a marriage, a quest. The choice is theirs this time. Act one ends here, about a quarter of the way through the book.',
    example:
      'Dorothy puts on the silver shoes and sets off down the road of yellow brick towards the Emerald City. The farm, the cyclone and the Munchkins are behind her; the road is the second act.',
    question: 'What does your hero decide to do, and what new world does that decision take them into?',
  },
  {
    key: 'b_story',
    act: 2,
    name: 'B story',
    place: { from: 25, to: 30 },
    explanation:
      'A second thread begins, usually a relationship, that carries the theme while the main plot carries the action: a friend, a love, a mentor, a rival. It gives the hero someone to talk to about what they are learning.',
    example:
      'In Jane Eyre the arrival at Thornfield brings Mr Rochester into Jane’s life. The main story is Jane making her own way in the world; the B story is what she and Rochester become to each other, and it is where the book’s heart is.',
    question: 'Which relationship begins or deepens here, and how does it carry what the story is about?',
  },
  {
    key: 'fun_and_games',
    act: 2,
    name: 'Fun and games',
    place: { from: 30, to: 50 },
    explanation:
      'The promise of the premise: the scenes the reader came for. The hero explores the new world, tries their hand, wins a little, meets its people. The stakes are real but the mood is lighter; the trouble is still at a distance.',
    example:
      'The Scarecrow, the Tin Woodman and the Cowardly Lion join Dorothy one after another; there are kalidahs, a river, a field of poppies. The book is enjoying its own idea, and so is the reader.',
    question: 'What are the scenes that deliver what your premise promised? Where does the hero get to play?',
  },
  {
    key: 'midpoint',
    act: 2,
    name: 'Midpoint',
    place: { from: 45, to: 55 },
    explanation:
      'Halfway through, the stakes rise and the story turns. Either a false victory (the hero seems to have won, but has not understood) or a false defeat (all seems lost, but is not). Often a clock starts here, and the hero stops reacting and starts acting.',
    example:
      'Darcy proposes to Elizabeth, insultingly, and she refuses him, furiously; then his letter arrives and she reads it, and realises how wrong she has been about Wickham and about him. The second half of Pride and Prejudice is a different book because of that letter.',
    question:
      'What happens at the centre of your story that raises the stakes and changes what the hero wants?',
  },
  {
    key: 'bad_guys_close_in',
    act: 2,
    name: 'Bad guys close in',
    place: { from: 55, to: 75 },
    explanation:
      'The opposition regroups and presses. Outside, the enemy gains ground; inside, the hero’s own flaw and the cracks in their team do the damage. Things get worse in steps, each one tightening the screw.',
    example:
      'After the Hispaniola reaches the island, Silver’s mutineers take the ship, the loyal party is besieged in the stockade, and Jim, on his own, is captured. Treasure Island spends its third quarter closing every door.',
    question: 'How does the pressure mount, from outside and from inside, after the midpoint?',
  },
  {
    key: 'all_is_lost',
    act: 2,
    name: 'All is lost',
    place: { from: 70, to: 75 },
    explanation:
      'The lowest point. The hero loses what they thought they needed, and often something or someone dies, literally or not. It is the mirror of the midpoint: if that was a false victory, this is the real defeat.',
    example:
      'Jane is at the altar with Rochester when the wedding is stopped, and the madwoman in the attic is revealed to be his wife. The life Jane had chosen is gone in a morning.',
    question: 'What does your hero lose, about three quarters of the way through, that they cannot get back?',
  },
  {
    key: 'dark_night_of_the_soul',
    act: 2,
    name: 'Dark night of the soul',
    place: { from: 75, to: 80 },
    explanation:
      'The hero sits with the loss. This is the quiet after the blow, where they feel the full weight of it and, somewhere in the dark, find the thing they had been told at the start and never understood.',
    example:
      'Jane leaves Thornfield with nothing and wanders the moors, starving, until she collapses at a stranger’s door. Those chapters are the dark night; what she finds in them is that she will not buy happiness with her self-respect.',
    question:
      'Where does your hero go, inside or out, to face what has happened? What do they finally understand?',
  },
  {
    key: 'break_into_three',
    act: 3,
    name: 'Break into three',
    place: { from: 80, to: 85 },
    explanation:
      'With the lesson learned, the hero sees the answer, often with help from the B story, and chooses to act. The two threads of the book come together. Act three begins.',
    example:
      'The Ghost of Christmas Yet to Come shows Scrooge his own neglected grave, and Scrooge, who has seen everything the night had to show him, swears to honour Christmas in his heart and to live in the past, the present and the future. The third act is that vow kept.',
    question: 'What does the hero now understand, and what plan does it give them?',
  },
  {
    key: 'finale',
    act: 3,
    name: 'Finale',
    place: { from: 85, to: 99 },
    explanation:
      'The hero puts the lesson into action and faces the opposition with what they have become. The old world is dismantled and a new one made, and the flaw from the first page is answered in deeds. The ending should feel earned, not handed over.',
    example:
      'Scrooge wakes on Christmas morning, sends the prize turkey to the Cratchits, walks the streets greeting strangers, goes to his nephew’s dinner, and raises Bob’s salary the next day. The man of the opening image could not have done one of those things.',
    question: 'How does your hero use what they have learned to win, and what does winning look like?',
  },
  {
    key: 'final_image',
    act: 3,
    name: 'Final image',
    place: { from: 99, to: 100 },
    explanation:
      'The last picture, matching the first and showing how much has changed. It is proof, not explanation: the reader sees the difference in a single scene.',
    example:
      'Dorothy clicks the heels of the silver shoes and is back on the Kansas prairie, running to Aunt Em, with the new farmhouse where the old one stood. The book began with a grey farm and a child who had to leave it; it ends with the same farm and a child glad to be home.',
    question: 'What single scene, set against your opening image, shows what has changed?',
  },
];

export const BEAT_KEYS = beats.map((beat) => beat.key);

export function findBeat(key: string): Beat | undefined {
  return beats.find((beat) => beat.key === key);
}

export function beatsOfAct(act: Act): Beat[] {
  return beats.filter((beat) => beat.act === act);
}
