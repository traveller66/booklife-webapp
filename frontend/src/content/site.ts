/**
 * All of the site's words, navigation and tool definitions live here.
 *
 * Want to change a headline, add a tool, or reorder the menu? Edit this file
 * only. Pages and components read from it, so a redesign (for example a
 * Claude Design hand-off) can change the look without touching the content.
 */
import type { IconName } from './icons';

export const site = {
  name: 'BookLife',
  tagline: 'A garden for your stories.',
  intro:
    'BookLife is a writer’s workshop for aspiring novelists: one warm place for your stories, characters, worlds and writing habits, with tools that help an idea grow from a seed into a finished book.',
  promise: 'Your words stay yours. BookLife never sends them to an AI service.',
  footerNote: 'Made by a writer, for writers. Free to use, and free of AI.',
};

/* ------------------------------------------------------------------ navigation */

export interface NavLink {
  to: string;
  label: string;
}

/** Top-level pages, in menu order. Tool pages are added from `tools` below. */
export const primaryNav: NavLink[] = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About' },
];

/* ------------------------------------------------------------------ tools */

/** Where a tool sits in the writing journey. */
export type Stage = 'ideation' | 'planning' | 'drafting' | 'revision' | 'submission';

export const stageNames: Record<Stage, string> = {
  ideation: 'Ideation',
  planning: 'Planning',
  drafting: 'Drafting',
  revision: 'Revision',
  submission: 'Submission',
};

/** `live` has a working page; `coming-soon` has a placeholder page; `planned` is only on the roadmap. */
export type ToolStatus = 'live' | 'coming-soon' | 'planned';

export interface Tool {
  /** URL segment: "stories" becomes /stories */
  slug: string;
  name: string;
  icon: IconName;
  /** One line for cards and menus. */
  tagline: string;
  /** A short paragraph for the tool's own page. */
  summary: string;
  /** What the tool will do once it is built. */
  features: string[];
  stage: Stage;
  status: ToolStatus;
}

/** Tools with a page of their own (phase 2 builds them; phase 1 shows what's coming). */
export const tools: Tool[] = [
  {
    slug: 'stories',
    name: 'My Stories',
    icon: 'book',
    tagline: 'Every draft, saved and within reach',
    summary:
      'The shelf where your work lives: stories in progress, finished pieces and the ones waiting for their turn. Open any of them in a moment and pick up where you left off.',
    features: [
      'Stories in work, saved and easy to find',
      'A home for each story: its chapters, scenes, people and places',
      'Word counts and last-edited dates at a glance',
      'Snapshots of earlier drafts, so revising is never scary',
    ],
    stage: 'drafting',
    status: 'live',
  },
  {
    slug: 'characters',
    name: 'Characters',
    icon: 'people',
    tagline: 'Profiles, arcs and the ties between them',
    summary:
      'Detailed profiles for protagonists, antagonists and the supporting cast: traits, backstory, wants and wounds, and how each of them changes. A relationship map keeps the whole cast consistent.',
    features: [
      'Profiles with traits, backstory, goals and voice',
      'Character arcs tracked across the story',
      'A relationship map that shows who matters to whom',
      'Cross-references so a detail changed once is right everywhere',
    ],
    stage: 'planning',
    status: 'live',
  },
  {
    slug: 'art',
    name: 'Art Grab',
    icon: 'palette',
    tagline: 'Covers, characters and picture-book pages',
    summary:
      'A place to collect and arrange the pictures a story needs: cover ideas, character portraits and illustrations for children’s books, imported from wherever you make them.',
    features: [
      'Import images and keep them with the story they belong to',
      'Cover and character galleries',
      'Page-by-page layouts for picture books',
      'Open-source generators only, if generation is ever added',
    ],
    stage: 'revision',
    status: 'coming-soon',
  },
  {
    slug: 'rhymes',
    name: 'Rhyme Helper',
    icon: 'music',
    tagline: 'The right word, in the right sound',
    summary:
      'Type a word and get rhymes that fit the meaning you’re after. Say what the line needs to mean, or let the helper ask, and it narrows the list to words that actually work.',
    features: [
      'Perfect and near rhymes from an open pronouncing dictionary',
      'Filter by meaning, syllable count and stress',
      'Works offline: the word lists live in the app',
      'Save favourites to a story’s notebook',
    ],
    stage: 'drafting',
    status: 'coming-soon',
  },
  {
    slug: 'goals',
    name: 'Goals',
    icon: 'target',
    tagline: 'Daily words, weekly habits, a book over time',
    summary:
      'Daily, weekly and cumulative word-count goals with progress charts and streaks, so the writing habit grows a little stronger every day.',
    features: [
      'Daily and weekly word-count targets',
      'Progress charts and streak tracking',
      'A gentle nudge when a day is slipping away',
      'Totals per story and across everything you write',
    ],
    stage: 'drafting',
    status: 'coming-soon',
  },
  {
    slug: 'notebook',
    name: 'Notebook',
    icon: 'notebook',
    tagline: 'Ideas, snippets and research, searchable',
    summary:
      'Jot a thought before it flutters off. Snippets, overheard lines, research clippings and half-formed ideas, tagged and searchable so they turn up when a story needs them.',
    features: [
      'Quick capture from any page',
      'Tags and full-text search',
      'Research clippings with their sources',
      'Attach a note to a story, a character or a place',
    ],
    stage: 'ideation',
    status: 'coming-soon',
  },
];

export function findTool(slug: string): Tool | undefined {
  return tools.find((tool) => tool.slug === slug);
}

/* ------------------------------------------------------------------ My Stories (live) */

/** The kinds of story the shelf holds, and what each is called. Keys match the API. */
export const storyKinds = {
  novel: 'Novel',
  childrens_book: 'Children’s book',
  short_story: 'Short story',
  other: 'Other',
} as const;

/** Where a story stands. Keys match the API. */
export const storyStatuses = {
  idea: 'Idea',
  drafting: 'Drafting',
  revising: 'Revising',
  finished: 'Finished',
} as const;

/** Every word on the My Stories pages. */
export const stories = {
  eyebrow: 'My Stories',
  heading: 'The shelf',
  intro:
    'Every story you have, newest edit first. Start a new one, or open one and pick up where you left off.',
  newStory: {
    heading: 'Start a new story',
    titleLabel: 'Title',
    titleHint: 'A working title is fine. You can change it any time.',
    kindLabel: 'What kind of story is it?',
    submit: 'Add to the shelf',
    saving: 'Adding…',
  },
  views: { shelf: 'On the shelf', archived: 'Put away' },
  empty: {
    shelf: 'The shelf is empty. Start a story above and it will appear here.',
    archived: 'Nothing has been put away.',
  },
  loading: 'Fetching the shelf…',
  edited: 'Edited',
  putAway: 'Put away',
  unreachable: {
    heading: 'The workshop is out of reach',
    text: 'BookLife could not reach the place your stories are kept. If you run BookLife on your own computer, start the backend and the database and try again. On the public website, stories arrive when the backend goes online.',
    retry: 'Try again',
  },
  story: {
    back: 'The shelf',
    loading: 'Opening the story…',
    notFound: 'There is no story at this address. It may have been deleted.',
    titleLabel: 'Title',
    kindLabel: 'Kind',
    statusLabel: 'Status',
    synopsisLabel: 'Synopsis',
    synopsisHint: 'What the story is about, in as many or as few words as you like.',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    archive: 'Put this story away',
    unarchive: 'Back on the shelf',
    archivedNote: 'This story is put away: kept, but off the shelf.',
    delete: 'Delete this story',
    confirm: {
      heading: 'Delete this story for good?',
      text: 'This removes the story and everything kept with it. If you only want it out of the way, put it away instead; that keeps it.',
      cancel: 'Keep it',
      confirm: 'Delete it',
      deleting: 'Deleting…',
    },
  },
};

/* ------------------------------------------------------------------ Characters (live) */

/** The part a character plays. Keys match the API. */
export const characterRoles = {
  protagonist: 'Protagonist',
  antagonist: 'Antagonist',
  supporting: 'Supporting',
  minor: 'Minor',
} as const;

/** Every word on the Characters pages: the cast on a story page, a profile, and the way in. */
export const characters = {
  eyebrow: 'Characters',
  /** The cast section on a story page. */
  cast: {
    heading: 'The cast',
    intro: 'Who is in this story. Open a profile, or add someone new.',
    loading: 'Gathering the cast…',
    empty: 'No one yet. Add the first character below.',
    add: {
      heading: 'Add a character',
      nameLabel: 'Name',
      nameHint: 'A first name or a nickname is fine. You can change it any time.',
      roleLabel: 'Role',
      submit: 'Add to the cast',
      saving: 'Adding…',
    },
  },
  /** /characters: the way in, since every character belongs to a story. */
  pick: {
    heading: 'Whose story?',
    intro: 'Characters live with their story. Open one to meet its cast, or to add someone new.',
    loading: 'Fetching the shelf…',
    empty: 'There are no stories yet. Start one on the shelf, and its cast can gather there.',
    toShelf: 'Go to the shelf',
  },
  /** /stories/:id/characters/:characterId: one profile. */
  profile: {
    back: 'The story',
    loading: 'Opening the profile…',
    notFound: 'There is no character at this address. They may have been deleted.',
    nameLabel: 'Name',
    roleLabel: 'Role',
    traitsLabel: 'Traits',
    traitsHint: 'What they are like: habits, manner, the small tells.',
    backstoryLabel: 'Backstory',
    backstoryHint: 'Where they come from, and what happened before page one.',
    arcLabel: 'Arc',
    arcHint: 'How they change across the story, or refuse to.',
    notesLabel: 'Notes',
    notesHint: 'Anything else: voice, appearance, loose ends.',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    delete: 'Delete this character',
    confirm: {
      heading: 'Delete this character for good?',
      text: 'This removes the profile. The story keeps everything else.',
      cancel: 'Keep them',
      confirm: 'Delete them',
      deleting: 'Deleting…',
    },
  },
};

/* ------------------------------------------------------------------ Relationships (live) */

/** The kinds of tie between two characters. Keys match the API; the list is symmetric. */
export const relationshipKinds = {
  family: 'Family',
  friend: 'Friend',
  ally: 'Ally',
  rival: 'Rival',
  enemy: 'Enemy',
  lover: 'Lover',
  mentor: 'Mentor',
  colleague: 'Colleague',
  other: 'Other',
} as const;

/** Every word on the relationship map (story page) and the ties on a profile. */
export const relationships = {
  /** The map, under the cast on a story page. */
  map: {
    heading: 'The relationship map',
    intro: 'Who matters to whom. Open a profile to tie two characters together.',
    loading: 'Tracing the ties…',
    needTwo: 'A map needs two characters. Add another above.',
    empty: 'No ties yet. Open a profile to link two characters.',
    listLabel: 'Every tie, in words',
  },
  /** The ties on a profile. */
  profile: {
    heading: 'Relationships',
    intro: 'Who this character is tied to. A tie is shared: it shows on both profiles.',
    loading: 'Tracing the ties…',
    empty: 'No ties yet.',
    alone: 'Add another character to the cast first; a tie needs two.',
    everyone: 'Tied to everyone in the cast already.',
    tieWith: 'Tie with',
    kindLabel: 'Kind',
    noteLabel: 'Note',
    save: 'Save',
    saving: 'Saving…',
    remove: 'Remove',
    removing: 'Removing…',
    add: {
      heading: 'Tie to someone',
      withLabel: 'With',
      noteHint: 'Optional. For a one-way tie such as a mentor, say which way.',
      submit: 'Add the tie',
      saving: 'Adding…',
    },
  },
};

/* ------------------------------------------------------------------ roadmap */

export interface RoadmapItem {
  name: string;
  blurb: string;
  /** Links to a tool page when one exists. */
  slug?: string;
}

export interface RoadmapStage {
  stage: Stage;
  intro: string;
  items: RoadmapItem[];
}

/** The whole workshop, stage by stage. Items with a slug have a page already. */
export const roadmap: RoadmapStage[] = [
  {
    stage: 'ideation',
    intro: 'Scaffolding for the blank page.',
    items: [
      {
        name: 'Idea & Concept Brainstormer',
        blurb:
          'Writing exercises, genre-specific suggestions and random story seeds to jump-start a concept.',
      },
      {
        name: 'Notebook',
        blurb: 'Thoughts, snippets and research, tagged and searchable.',
        slug: 'notebook',
      },
      {
        name: 'Writing Prompts Generator',
        blurb: 'Prompts that adapt to genre, character type or story stage, for when the words won’t come.',
      },
      {
        name: 'Research Integration',
        blurb: 'Web clippings and references stored in the app, next to the story that needs them.',
      },
    ],
  },
  {
    stage: 'planning',
    intro: 'Shape before sentences.',
    items: [
      { name: 'Characters', blurb: 'Profiles, arcs and a relationship map.', slug: 'characters' },
      {
        name: 'Plot Outline Planner',
        blurb: 'Three-act, Hero’s Journey and Snowflake templates for arcs, pacing and climaxes.',
      },
      {
        name: 'Scene & Chapter Organizer',
        blurb: 'Plan scenes, reorder chapters, track objective, location, tension and point of view.',
      },
      {
        name: 'Worldbuilding Toolkit',
        blurb: 'Settings, cultures, histories and the rules of magic or technology, cross-referenced.',
      },
      {
        name: 'Timeline & Chronology',
        blurb: 'Keep events, ages and cause-and-effect in order.',
      },
      {
        name: 'Conflict & Tension Mapper',
        blurb: 'See motivations, conflicts and climaxes laid out, so tension rises where it should.',
      },
    ],
  },
  {
    stage: 'drafting',
    intro: 'Words on the page, day after day.',
    items: [
      { name: 'My Stories', blurb: 'Every draft, saved and within reach.', slug: 'stories' },
      { name: 'Goals', blurb: 'Word counts, streaks and progress charts.', slug: 'goals' },
      { name: 'Rhyme Helper', blurb: 'Rhymes that fit the meaning you need.', slug: 'rhymes' },
      {
        name: 'Thesaurus & Vocabulary',
        blurb: 'Synonyms and phrasing that suit the tone of the scene.',
      },
      {
        name: 'Motivation Dashboard',
        blurb: 'Progress summaries, quotes and rotating prompts to keep the spark lit.',
      },
    ],
  },
  {
    stage: 'revision',
    intro: 'Make it true, then make it shine.',
    items: [
      { name: 'Art Grab', blurb: 'Covers, character art and picture-book pages.', slug: 'art' },
      {
        name: 'Grammar & Style Checker',
        blurb: 'Grammar, punctuation, readability and style notes tuned for narrative prose.',
      },
      {
        name: 'Dialogue Enhancer',
        blurb: 'Checks for authenticity, variety, character voice and pacing.',
      },
      {
        name: 'Tone & Mood Analyzer',
        blurb: 'Sentence- and paragraph-level feedback on emotional impact and consistency.',
      },
      {
        name: 'Revision Tracker',
        blurb: 'Snapshots of drafts, side-by-side comparison and notes on what changed.',
      },
      {
        name: 'Writing Insights',
        blurb: 'Sentence length, dialogue versus exposition, pacing trends and narrative density.',
      },
    ],
  },
  {
    stage: 'submission',
    intro: 'Out into the world.',
    items: [
      {
        name: 'Beta Reader Portal',
        blurb: 'Share securely, collect comments and inline suggestions, let readers vote on what lands.',
      },
      {
        name: 'Export & Submission Assistant',
        blurb: 'Manuscript formatting, query letters and submission guidelines in one place.',
      },
    ],
  },
];

/* ------------------------------------------------------------------ home page */

export const home = {
  eyebrow: 'A writer’s workshop',
  headline: 'Grow a story from a seed.',
  lede: site.intro,
  primaryCta: { to: '/about', label: 'See how it works' },
  secondaryCta: { to: '/stories', label: 'Peek at the tools' },
  toolsHeading: 'The workshop',
  toolsIntro: 'Six tools to start with. Each one is a small, honest helper, not a ghostwriter.',
  journeyHeading: 'From seed to book',
  journey: [
    {
      title: 'Plant',
      text: 'Catch ideas before they flutter off. Brainstorm, prompt, jot and research in one notebook.',
    },
    {
      title: 'Tend',
      text: 'Build characters, worlds and timelines that stay consistent as the story grows.',
    },
    {
      title: 'Bloom',
      text: 'Write every day with goals you can feel, then revise with tools that respect your voice.',
    },
  ],
  quote: {
    text: 'You can always edit a bad page. You can’t edit a blank page.',
    by: 'Jodi Picoult',
  },
};

/* ------------------------------------------------------------------ about page */

export const about = {
  headline: 'Why BookLife?',
  paragraphs: [
    'Writing a novel asks for creativity, organisation, discipline and refinement, all at once, over months. Most tools help with one of those. BookLife is designed, from research in writing pedagogy, cognitive science and workflow design, to help with all four, in one quiet place.',
    'It is being built for one writer first, with the structure to welcome many later. It runs on a laptop today and on a free website when it is ready.',
    'And it does its work without artificial intelligence. Rhymes come from a pronouncing dictionary, structure from the templates writers have used for decades, and insight from counting and comparing your own words. Nothing you write is sent anywhere.',
  ],
  roadmapHeading: 'The whole workshop',
  roadmapIntro:
    'Twenty-three tools, each for a part of the journey. The ones with a page already are linked; the rest are planned.',
};
