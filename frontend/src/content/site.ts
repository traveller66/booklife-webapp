/**
 * All of the site's words, navigation and tool definitions live here.
 *
 * Want to change a headline, add a tool, or reorder the menu? Edit this file
 * only. Pages and components read from it, so a redesign (for example a
 * Claude Design hand-off) can change the look without touching the content.
 */
import type { SceneStatus } from '../lib/manuscript';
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
      'The shelf where your work lives, and the editor behind every story on it: chapters and scenes to write in, a corkboard to shape them, a beat sheet to check the structure, and the cast at hand.',
    features: [
      'A book editor for each story: chapters, scenes and the words themselves',
      'A corkboard of every scene: what happens, what it is for, where, through whose eyes',
      'Word counts and page counts as you write, against the length you are aiming for',
      'Snapshots of earlier drafts, so revising is never scary',
    ],
    stage: 'drafting',
    status: 'live',
  },
  {
    slug: 'characters',
    name: 'Characters',
    icon: 'people',
    tagline: 'Profiles, sketches and the ties between them',
    summary:
      'Everyone you have made, in one place: detailed profiles for protagonists, antagonists and the supporting cast, a sketch of seven prompts to see each of them whole, and character ideas kept outside any story until one needs them. A relationship map keeps each cast consistent.',
    features: [
      'Profiles with traits, backstory, arc and notes',
      'A sketch for every character: appearance, voice, wants, fears, wound and secret',
      'Character ideas started outside any story, and placed in one when ready',
      'A relationship map that shows who matters to whom',
    ],
    stage: 'planning',
    status: 'live',
  },
  {
    slug: 'worlds',
    name: 'Worldbuilding',
    icon: 'globe',
    tagline: 'Places, peoples and the rules they live by',
    summary:
      'The worlds your stories happen in: their places and landscapes, cultures, faiths and histories, and the laws of magic or technology that hold them together. Entries nest inside each other, so a city sits inside its region, and one world can hold a whole series.',
    features: [
      'A world’s description and its rules, in one place',
      'Places, cultures, factions, creatures and more, nested as deep as you like',
      'Every story set in a world, a click away',
      'A map or a picture for any entry, from Art Grab',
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
      'A place to collect and arrange the pictures a story needs: cover ideas, character portraits, maps and the pages of a picture book, brought in from wherever you make them.',
    features: [
      'Bring in pictures and keep them with the story they belong to',
      'Covers, character portraits and maps, a click from where they are used',
      'A picture book’s pages, put in reading order',
      'Open-source generators only, if generation is ever added',
    ],
    stage: 'revision',
    status: 'live',
  },
  {
    slug: 'goals',
    name: 'Goals',
    icon: 'target',
    tagline: 'Daily words, weekly habits, a book over time',
    summary:
      'A daily and a weekly word target, counted from the words you add to your scenes as you write, with a streak and the last thirty days in a chart, so the writing habit grows a little stronger every day.',
    features: [
      'Daily and weekly word targets, counted as you write',
      'Today, the week and the streak at a glance',
      'The last thirty days as a chart',
      'Your own day: midnight to midnight where you are',
    ],
    stage: 'drafting',
    status: 'live',
  },
  {
    slug: 'notebook',
    name: 'Notebook',
    icon: 'notebook',
    tagline: 'Ideas, snippets and research, searchable',
    summary:
      'Jot a thought before it flutters off. Snippets, overheard lines, research clippings and half-formed ideas, tagged and searchable so they turn up when a story needs them.',
    features: [
      'Jot a note from any page, tied to the story you are in',
      'Tags, and search that knows "dragons" from "dragon"',
      'Research clippings with their sources',
      'Every note on a story, a click away',
    ],
    stage: 'ideation',
    status: 'live',
  },
  {
    slug: 'export',
    name: 'Export',
    icon: 'download',
    tagline: 'Your work as files you keep',
    summary:
      'Everything in BookLife as plain text or Markdown files on your own computer: one story with all it holds, every story, one character, everyone, or the whole workshop. The files are made in your browser; nothing is sent anywhere.',
    features: [
      'One story as a folder: the book, every scene with its outline, the cast, the ties, the beat sheet, the notes and the world',
      'Every story at once, put-away ones included',
      'One character, or everyone with the sketches',
      'The whole workshop in one file, with a copy of the data for a future import',
    ],
    stage: 'submission',
    status: 'live',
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
  heading: 'The Shelf',
  intro:
    'Every story you have, newest edit first. Start a new one, or open one and pick up where you left off.',
  newStory: {
    heading: 'Start a New Story',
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
  open: 'Open in the editor',
  /** The writer's name, which the shelf is called by. */
  you: {
    label: 'Your name',
    formLabel: 'Name the shelf',
    hint: 'The shelf is named after you: “Natahlia’s Stories”. First name or full name, as you like.',
    unnamed: 'This shelf has no name yet.',
    writingAs: 'Writing as',
    set: 'Put your name on it',
    change: 'Change your name',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    cancel: 'Cancel',
    needed: 'A name needs at least one letter.',
  },
  unreachable: {
    heading: 'The Workshop Is Out of Reach',
    text: 'BookLife could not reach the place your stories are kept. On the website, the workshop sleeps after a quiet spell and takes up to a minute to wake. If you run BookLife on your own computer, start the backend and the database.',
    waking: 'Waking it up: trying again in a moment…',
    retry: 'Try again',
  },
  story: {
    back: 'The Shelf',
    loading: 'Opening the story…',
    notFound: 'There is no story at this address. It may have been deleted.',
    titleLabel: 'Title',
    kindLabel: 'Kind',
    statusLabel: 'Status',
    synopsisLabel: 'Synopsis',
    synopsisHint: 'What the story is about, in as many or as few words as you like.',
    targetLabel: 'Target length, in words',
    targetHint:
      'Optional. The length you are aiming for; the beat sheet measures the draft against it until the draft is longer. Leave it empty for no target.',
    targetInvalid: 'A target is a whole number of words, at least 1.',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    archive: 'Put this story away',
    unarchive: 'Back on the shelf',
    archivedNote: 'This story is put away: kept, but off the shelf.',
    delete: 'Delete this story',
    /** Step 34: the way to the Export page with this story chosen. */
    export: {
      heading: 'Keep a Copy',
      text: 'The whole story as a folder of files on your own computer: the book, every scene, the cast, the beat sheet, the notes and the world.',
      link: 'Export this story',
    },
    confirm: {
      heading: 'Delete This Story for Good?',
      text: 'This removes the story and everything written in it: chapters, scenes, beats and pictures. If you only want it out of the way, put it away instead; that keeps it.',
      castLegend: 'Its Characters',
      keepCast:
        'Keep them as sketches. Their profiles and sketches stay; their ties and points of view in this story go with it.',
      deleteCast: 'Delete them too.',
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

/** Every word on the Characters pages: the cast on a story page, the Characters page, and a profile. */
export const characters = {
  eyebrow: 'Characters',
  /** The cast section on a story page. */
  cast: {
    heading: 'The Cast',
    intro: 'Who is in this story. Open a profile, or add someone new.',
    loading: 'Gathering the cast…',
    empty: 'No one yet. Add the first character below.',
    add: {
      heading: 'Add a Character',
      nameLabel: 'Name',
      nameHint: 'A first name or a nickname is fine. You can change it any time.',
      roleLabel: 'Role',
      submit: 'Add to the cast',
      saving: 'Adding…',
    },
  },
  /** /characters: everyone the writer has, the sketches first, then each story's cast. */
  all: {
    heading: 'Characters',
    intro:
      'Everyone you have made, in their stories and out of them. A sketch is a character idea with no story yet; it waits here, and can be placed in a story whenever it is ready.',
    loading: 'Gathering everyone…',
    sketchesHeading: 'Character Sketches',
    sketchesIntro: 'Ideas for people, kept until a story needs them. Open one to sketch them out.',
    sketchesEmpty: 'No sketches yet. Start one below.',
    storiesHeading: 'In Their Stories',
    storiesIntro: 'Each story’s cast. Open a profile here, or open the story to add to its cast.',
    storiesEmpty: 'No one is in a story yet. Add characters from a story’s page on the shelf.',
    putAway: 'Put away',
    castLabel: 'The cast of',
    start: {
      heading: 'Start a Sketch',
      nameLabel: 'Name',
      nameHint: 'A first name, a nickname, or just “the ferryman” for now.',
      taglineLabel: 'In a Line',
      taglineHint: 'Optional. Who they are in one breath: “a retired lighthouse keeper who talks to gulls”.',
      submit: 'Start the sketch',
      saving: 'Starting…',
      started: 'Started. Open the sketch to fill it in.',
    },
  },
  /** /characters/:characterId, and /stories/:id/characters/:characterId: one profile. */
  profile: {
    back: 'The Story',
    backToAll: 'All Characters',
    loading: 'Opening the profile…',
    notFound: 'There is no character at this address. They may have been deleted.',
    inStory: 'In',
    isSketch: 'A sketch: not in a story yet.',
    nameLabel: 'Name',
    roleLabel: 'Role',
    storyLabel: 'Story',
    storyHint:
      'Place them in a story, move them to another, or keep them as a sketch. Someone a scene is told by, who is tied to another character, or who a picture shows, stays in their story until untied.',
    noStory: 'None: a sketch',
    traitsLabel: 'Traits',
    traitsHint: 'What they are like: habits, manner, the small tells.',
    backstoryLabel: 'Backstory',
    backstoryHint: 'Where they come from, and what happened before page one.',
    arcLabel: 'Arc',
    arcHint: 'How they change across the story, or refuse to.',
    notesLabel: 'Notes',
    notesHint: 'Anything else: loose ends, questions, things to check.',
    sketch: {
      heading: 'The Sketch',
      intro: 'Seven prompts to see them whole. Answer the ones that help and leave the rest.',
      taglineLabel: 'In a Line',
      taglineHint: 'Who they are in one breath.',
      appearanceLabel: 'Appearance',
      appearanceHint: 'What they look like, how they carry themselves, what they wear without thinking.',
      voiceLabel: 'Voice',
      voiceHint:
        'How they speak: the words they reach for, the ones they never use, how they sound angry or glad.',
      wantsLabel: 'Wants',
      wantsHint: 'What they are after, in the story and in life, and what they would do to get it.',
      fearsLabel: 'Fears',
      fearsHint: 'What they avoid, and what they would never admit to fearing.',
      woundLabel: 'Wound',
      woundHint: 'The thing that happened to them that still shapes what they do.',
      secretLabel: 'Secret',
      secretHint: 'What they are hiding, from others or from themselves.',
    },
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    delete: 'Delete this character',
    /** Step 34: the way to the Export page with this character chosen. */
    export: 'Export this character',
    confirm: {
      heading: 'Delete This Character for Good?',
      text: 'This removes the profile and the sketch. A story keeps everything else.',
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
    heading: 'The Relationship Map',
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
      heading: 'Tie to Someone',
      withLabel: 'With',
      noteHint: 'Optional. For a one-way tie such as a mentor, say which way.',
      submit: 'Add the tie',
      saving: 'Adding…',
    },
  },
};

/* ------------------------------------------------------------------ Worldbuilding (live) */

/** What an entry in a world is. Keys match the API (V6); a location is shown as a place. */
export const entryKinds = {
  location: 'Place',
  landscape: 'Landscape',
  culture: 'Culture',
  religion: 'Religion',
  history: 'History',
  faction: 'Faction',
  creature: 'Creature',
  object: 'Object',
  language: 'Language',
  map: 'Map',
} as const;

/** Every word on the Worldbuilding pages: the worlds, one world, one entry, and a story's world. */
export const worlds = {
  eyebrow: 'Worldbuilding',
  /** /worlds: every world the writer has. */
  list: {
    back: 'The Workshop',
    heading: 'Your Worlds',
    intro:
      'The places your stories happen: their lands and peoples, their histories, and the rules they live by. One world can hold a single story or a whole series.',
    loading: 'Unrolling the maps…',
    empty: 'No worlds yet. Name the first one above, and start filling it in.',
    open: 'Open the world',
    edited: 'Edited',
  },
  newWorld: {
    heading: 'Begin a New World',
    nameLabel: 'Name',
    nameHint: 'A working name is fine. You can change it any time.',
    submit: 'Add the world',
    saving: 'Adding…',
  },
  /** /worlds/:id: one world, what is in it, and the stories set there. */
  world: {
    back: 'Your Worlds',
    loading: 'Opening the world…',
    notFound: 'There is no world at this address. It may have been deleted.',
    nameLabel: 'Name',
    descriptionLabel: 'Description',
    descriptionHint: 'The look and feel of the place: its size, its weather, what a traveller notices first.',
    rulesLabel: 'Rules',
    rulesHint:
      'How the world works: magic, technology, physics, politics. What is possible here, what it costs, and what is never allowed.',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    delete: 'Delete this world',
    confirm: {
      heading: 'Delete This World for Good?',
      text: 'This removes the world and everything in it. Stories set here stay on the shelf, with no world.',
      cancel: 'Keep it',
      confirm: 'Delete it',
      deleting: 'Deleting…',
    },
  },
  entries: {
    heading: 'What Is in It',
    intro:
      'Places, peoples, histories and more. Put an entry inside another to nest it: a city inside a region inside a continent.',
    loading: 'Gathering what is in it…',
    empty: 'Nothing here yet. Add the first entry below.',
    filterLabel: 'Show',
    allKinds: 'Every kind',
    noneOfKind: 'Nothing of this kind yet.',
    within: 'in',
    add: {
      heading: 'Add an Entry',
      nameLabel: 'Name',
      kindLabel: 'Kind',
      parentLabel: 'Inside',
      top: 'Nothing: the top of the world',
      submit: 'Add to the world',
      saving: 'Adding…',
    },
  },
  storiesHere: {
    heading: 'Stories Set Here',
    empty: 'No story is set in this world yet. Choose it on a story’s overview.',
    putAway: 'Put away',
  },
  /** /worlds/:id/entries/:entryId: one entry. */
  entry: {
    back: 'The World',
    loading: 'Opening the entry…',
    notFound: 'There is nothing at this address. It may have been deleted.',
    path: 'Inside',
    pathLabel: 'Where it sits',
    nameLabel: 'Name',
    kindLabel: 'Kind',
    parentLabel: 'Inside',
    top: 'Nothing: the top of the world',
    summaryLabel: 'Summary',
    summaryHint: 'A line or two: what it is, at a glance.',
    bodyLabel: 'Notes',
    bodyHint: 'Everything else: its history, its people, its secrets.',
    childrenHeading: 'Inside It',
    childrenEmpty: 'Nothing inside it yet. Add an entry on the world’s page and put it in here.',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    delete: 'Delete this entry',
    confirm: {
      heading: 'Delete This Entry for Good?',
      text: 'This removes the entry. Whatever is inside it moves up to the top of the world.',
      cancel: 'Keep it',
      confirm: 'Delete it',
      deleting: 'Deleting…',
    },
  },
  /** The world section on a story's overview. */
  storyWorld: {
    heading: 'The World',
    intro: 'Where this story is set. One world can hold more than one story.',
    label: 'World',
    none: 'No world yet',
    loading: 'Fetching your worlds…',
    open: 'Open the world',
    build: 'Build a new world',
    saving: 'Saving…',
    saved: 'Saved.',
  },
};

/* ------------------------------------------------------------------ Goals (live) */

/** Every word on the Goals page. Counts are worded in lib/goals.ts. */
export const goals = {
  eyebrow: 'Goals',
  back: 'The Workshop',
  heading: 'Your Writing Days',
  intro:
    'Every word you add to a scene counts toward today. Set a target for the day and one for the week, and watch the habit grow.',
  loading: 'Counting the words…',
  now: 'Where You Stand',
  today: {
    heading: 'Today',
    ofTarget: 'of',
    noTarget: 'Set a daily target below to see how far along you are.',
    met: 'Done for today. Anything more is a gift.',
    toGo: 'to go.',
  },
  week: {
    heading: 'This Week',
    since: 'since Monday',
    noTarget: 'Set a weekly target below to measure the week.',
    met: 'The week’s target is met.',
    toGo: 'to go this week.',
  },
  streak: {
    heading: 'Streak',
    unitTarget: 'in a row at your daily target',
    unitAny: 'in a row with words written',
    none: 'Write today to start one.',
    keepGoing: 'Write today to keep it going.',
    counting: 'Today counts already.',
  },
  chart: {
    heading: 'The Last Thirty Days',
    intro: 'Words added each day, today on the right.',
    target: 'Daily target',
    total: 'In thirty days',
    best: 'Best day',
    written: 'Days with words',
    nothing: 'Nothing written in the last thirty days yet. The first bar is one scene away.',
    tableToggle: 'Show the days as a table',
    tableDay: 'Day',
    tableWords: 'Words added',
    tableMet: 'Target met',
    yes: 'Yes',
    no: 'No',
  },
  targets: {
    heading: 'Your Targets',
    intro: 'Leave a field empty for no target. A streak counts the days you meet the daily one.',
    dailyLabel: 'Words a day',
    dailyHint:
      '500 a day is a 90,000-word draft in about six months; 1,667 a day is 50,000 words in a month.',
    weeklyLabel: 'Words a week',
    weeklyHint: 'A week runs Monday to Sunday.',
    save: 'Save the targets',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
  },
  howItCounts: {
    heading: 'How It Counts',
    added:
      'Only words you add count. Cutting words never takes anything away from a day, so revising is safe.',
    zonePrefix: 'Your days run midnight to midnight,',
    zoneSuffix: 'time, taken from this browser.',
    since:
      'Counting began the day Goals arrived; words written before then are in your stories, not in these days.',
  },
};

/* ------------------------------------------------------------------ Notebook (live) */

/** Every word of the Notebook: the list, one note, and Jot in the header. */
export const notebook = {
  eyebrow: 'Notebook',
  /** /notebook: every note, searchable. */
  list: {
    back: 'The Workshop',
    heading: 'Your Notebook',
    intro:
      'Ideas, overheard lines, research and half-formed thoughts. Tag them, tie them to a story, and find them again when the story needs them.',
    loading: 'Turning the pages…',
    empty: 'Nothing jotted yet. The first note is a sentence away.',
    noMatch: 'No note matches that. Try other words, or fewer.',
    more: 'Showing the newest 200 notes. Search to reach the older ones.',
    edited: 'Edited',
    untitled: 'An empty note',
  },
  newNote: {
    heading: 'Jot Something Down',
    bodyLabel: 'The note',
    bodyHint: 'A line, a scene idea, a quotation: anything.',
    titleLabel: 'Title',
    titleHint: 'Optional. Without one, the first line names the note.',
    tagsLabel: 'Tags',
    tagsHint: 'Words to find it by, with commas between: dragons, old map.',
    sourceLabel: 'Source',
    sourceHint: 'Where a clipping came from: a link, a book and page, a conversation.',
    storyLabel: 'Story',
    noStory: 'No story',
    more: 'Title, source and story',
    submit: 'Add to the notebook',
    saving: 'Adding…',
    added: 'Added to the notebook.',
    needsWords: 'A note needs a few words.',
  },
  search: {
    label: 'Search your notes',
    hint: 'Words find their other forms too. Put a phrase in quotes; put a minus before a word to leave it out.',
    submit: 'Search',
    clear: 'Show every note',
    tagsLabel: 'Tags',
    storyFilter: 'Notes on',
  },
  /** /notebook/:id: one note. */
  note: {
    back: 'Your Notebook',
    eyebrow: 'Note',
    loading: 'Opening the note…',
    notFound: 'There is no note at this address. It may have been deleted.',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    delete: 'Delete this note',
    openStory: 'Open the story',
    confirm: {
      heading: 'Delete This Note for Good?',
      text: 'This removes the note from your notebook. It cannot be brought back.',
      cancel: 'Keep it',
      confirm: 'Delete it',
      deleting: 'Deleting…',
    },
  },
  /** The notes on a story, from its overview. */
  storyNotes: {
    heading: 'Notes on This Story',
    intro: 'Ideas and research tied to this story. Jot, at the top of every page, adds one while you work.',
    open: 'Open the notes',
  },
  /** Jot, in the header of every page. */
  jot: {
    button: 'Jot',
    heading: 'Jot It Down',
    bodyLabel: 'What is on your mind?',
    tagsLabel: 'Tags',
    tagsHint: 'Optional, with commas between.',
    tieToStory: 'Tie it to the story open now',
    submit: 'Save the note',
    saving: 'Saving…',
    saved: 'Saved to your notebook.',
    open: 'Open it',
    close: 'Close',
  },
};

/* ------------------------------------------------------------------ Art Grab (live) */

/** What each kind of picture is called. Keys match the API. */
export const artKinds = {
  cover: 'Cover',
  character: 'Character',
  page: 'Picture-book page',
  map: 'Map',
  other: 'Other',
} as const;

/** Every word on the Art Grab pages, and on the pictures shown elsewhere. */
export const art = {
  eyebrow: 'Art Grab',
  /** /art: every picture, and the way to add one. */
  list: {
    back: 'The Workshop',
    heading: 'Your Pictures',
    intro:
      'Covers, character portraits, maps and the pages of a picture book, kept with the stories they belong to. Bring them in from wherever you make them.',
    loading: 'Opening the portfolio…',
    empty: 'No pictures yet. Add the first one above.',
    noMatch: 'No picture matches that.',
    more: 'Showing the newest 500 pictures.',
    kindsLabel: 'Kinds',
    everyKind: 'Every kind',
    storyLabel: 'Show pictures for',
    everyStory: 'Every story',
  },
  upload: {
    heading: 'Add a Picture',
    fileLabel: 'The picture',
    fileHint:
      'A PNG, JPEG, WebP or GIF, up to 10 MB. Large pictures are kept at 2,000 pixels on their longest side, and what a camera records about where and when a photo was taken is left out.',
    drop: 'Or drop a picture here.',
    chosen: 'Chosen',
    preview: 'The picture you chose',
    titleLabel: 'Title',
    titleHint: 'Optional. Without one, the file’s name is used.',
    altLabel: 'Description',
    altHint: 'What the picture shows, in a sentence, for anyone who cannot see it.',
    kindLabel: 'Kind',
    storyLabel: 'Story',
    noStory: 'No story',
    characterLabel: 'Character',
    noCharacter: 'No one in particular',
    submit: 'Add to Art Grab',
    saving: 'Adding the picture…',
    added: 'Added to Art Grab.',
    needsFile: 'Choose a picture first.',
  },
  /** The pages of one story's picture book, on /art?story=… */
  book: {
    heading: 'The Picture Book',
    intro: 'This story’s pages, in reading order. Move a page with the arrows.',
    page: 'Page',
    moveUp: 'Move up',
    moveDown: 'Move down',
  },
  /** /art/:id: one picture. */
  picture: {
    back: 'Art Grab',
    loading: 'Opening the picture…',
    notFound: 'There is no picture at this address. It may have been deleted.',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    delete: 'Delete this picture',
    openFull: 'Open it at full size',
    details: 'About the picture',
    size: 'Size',
    pixels: 'pixels',
    file: 'File',
    added: 'Added',
    usedHeading: 'Where It Appears',
    usedEmpty: 'Not shown anywhere else yet. A world entry can show it from its own page.',
    storyIs: 'Kept with',
    characterIs: 'Shows',
    entryIs: 'Shown by',
    confirm: {
      heading: 'Delete This Picture for Good?',
      text: 'This removes the picture and its file. A world entry that shows it will show none. It cannot be brought back.',
      cancel: 'Keep it',
      confirm: 'Delete it',
      deleting: 'Deleting…',
    },
  },
  /** A strip of pictures, on a story's overview and a character's profile. */
  storyPictures: {
    heading: 'Pictures for This Story',
    intro: 'Covers, characters and the pages of a picture book, kept with this story.',
    empty: 'No pictures with this story yet.',
  },
  characterPictures: {
    heading: 'Pictures',
    intro: 'Portraits and sketches of this character.',
    empty: 'No pictures of this character yet.',
  },
  strip: {
    loading: 'Fetching the pictures…',
    add: 'Add a picture',
    open: 'Open in Art Grab',
    more: 'There are more in Art Grab.',
  },
  /** A world entry's picture. */
  entryPicture: {
    heading: 'The Picture',
    intro: 'A map, a view, a likeness: one picture from Art Grab for this entry.',
    label: 'Picture',
    none: 'No picture',
    save: 'Show this picture',
    saving: 'Saving…',
    saved: 'Saved.',
    empty: 'Art Grab has no pictures yet.',
    add: 'Add one in Art Grab',
    open: 'Open in Art Grab',
  },
};

/* ------------------------------------------------------------------ Tesni, the cat (step 25) */

/** The button that brings Tesni onto the home page's Workshop cards, or sends her off. */
/* ------------------------------------------------------------------ Export (live) */

/** Every word on the Export page (step 34). */
export const exports = {
  eyebrow: 'Export',
  heading: 'Your Work as Files',
  intro:
    'Choose what to export and BookLife makes the files in your browser, then saves them with your other downloads. A story or the whole workshop comes as a zip that opens as a folder; one character comes as one file. Nothing is sent anywhere.',
  loading: 'Looking at what there is to export…',
  what: {
    legend: 'What to Export',
    story: 'One story',
    storyLabel: 'Which story',
    stories: 'Every story',
    storiesHint: 'Put-away stories included, in a folder of their own, and every loose note under Notebook.',
    character: 'One character',
    characterLabel: 'Who',
    characters: 'Everyone',
    charactersHint: 'Every character, the sketches too, and every loose note under Notebook.',
    everything: 'The whole workshop',
    everythingHint:
      'Every story, everyone, every world, the notebook, the goals, and a list of the pictures.',
    noStories: 'There is no story to export yet.',
    noCharacters: 'There is no character to export yet.',
    putAway: 'put away',
    sketch: 'a sketch',
  },
  format: {
    legend: 'Format',
    text: 'Plain text (.txt)',
    textHint: 'Opens anywhere: Notepad, Word, a phone.',
    markdown: 'Markdown (.md)',
    markdownHint: 'For Obsidian, Scrivener and other tools that read it.',
  },
  make: 'Make the file',
  making: 'Gathering…',
  made: 'is ready in your downloads.',
  pictures: 'Pictures are listed in the export, not included: their files stay in BookLife.',
};

export const tesni = {
  /** While she is away. */
  call: 'Call Tesni',
  /** While she is out: a spray of water sends her running. */
  spray: 'Spray Tesni',
};

/* ------------------------------------------------------------------ Birthdays (step 35) */

/** A birthday the site celebrates: whose, when, and with what words. */
export interface Celebration {
  /**
   * Whose: the SHA-256 of their sign-in email (trimmed, lower-case), as hex.
   * The site's JavaScript is public, so it carries no address.
   */
  emailFingerprint: string;
  /** The day, by the clock of the device they open the site on: 1 to 12, 1 to 31. */
  month: number;
  day: number;
  heading: string;
  text: string;
}

/** Natahlia, 3 November (Rick, 2026-11-03: "your parents love you!!!"). */
export const celebrations: Celebration[] = [
  {
    emailFingerprint: '41dae2bea696173e8c3e131a4ecfaffa99331c6b1aebaeddf9d87288161a21aa',
    month: 11,
    day: 3,
    heading: 'Happy Birthday, Natahlia!',
    text: 'Your parents love you!!!',
  },
];

/** The greeting's other words. */
export const greeting = {
  /** The button that closes the card; the tune plays on. */
  close: 'Hooray!',
};

/* ------------------------------------------------------------------ Sign-in and the family (step 23) */

/** Every word on Sign In, Join, Reset and the owner's Family page, and in the header. */
export const auth = {
  eyebrow: 'Your Workshop',
  fields: {
    displayName: 'Your name',
    displayNameHint: 'What your shelf is called by: “Natahlia’s Stories”.',
    email: 'Email',
    password: 'Password',
    newPassword: 'Choose a password',
    passwordHint: 'At least 10 characters. A few words together are easy to remember and hard to guess.',
    /** The eye button in a password box; it says whether it is on through aria-pressed. */
    showPassword: 'Show password',
  },
  header: {
    signIn: 'Sign in',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    family: 'Family',
    signedInAs: 'Signed in as',
  },
  /** /sign-in, and the first visit's setting up. */
  signIn: {
    heading: 'Sign In',
    intro: 'Your stories, characters, worlds and notes are waiting.',
    submit: 'Sign in',
    working: 'Signing in…',
    invited: 'New here? Open the invite link you were sent.',
    forgotten: 'Forgotten your password? Ask the person who invited you for a reset link.',
    checking: 'Opening the workshop…',
  },
  setUp: {
    heading: 'Make This Workshop Yours',
    intro:
      'You are the first one here. The account you make now owns this workshop: the stories already in it become yours, and you can invite your family from the Family page.',
    submit: 'Set up the workshop',
    working: 'Setting up…',
  },
  /** /join#code: an invite link. */
  join: {
    heading: 'Join the Workshop',
    invitedBy:
      'invited you to their BookLife workshop. Everything you write here is your own: no one else sees it.',
    submit: 'Join',
    working: 'Joining…',
    checking: 'Reading the invite…',
    noCode: 'This page needs the whole invite link. Open the link you were sent again, or ask for a new one.',
  },
  /** /reset#code: a reset link. */
  reset: {
    heading: 'Choose a New Password',
    forName: 'A new password for',
    submit: 'Save the new password',
    working: 'Saving…',
    checking: 'Reading the link…',
    noCode: 'This page needs the whole reset link. Open the link you were sent again, or ask for a new one.',
    after: 'Every other place you were signed in is signed out.',
  },
  /** A link that will not do, on Join or Reset. */
  spent: {
    heading: 'This Link Will Not Work',
    signIn: 'Go to sign in',
  },
  /** /family: the owner's page. */
  family: {
    back: 'Your Stories',
    heading: 'Your Family',
    intro:
      'Invite the people you want to write here. Each one gets a workshop of their own: their stories, characters, worlds, notes and pictures are theirs alone.',
    loading: 'Gathering the family…',
    notOwner: 'Only the person who set up this workshop looks after the family.',
    membersHeading: 'Who Can Sign In',
    owner: 'Owner',
    you: 'you',
    joined: 'Joined',
    lastSeen: 'Last signed in',
    never: 'Not signed in yet',
    resetLink: 'Make a reset link',
    inviteHeading: 'Invite Someone',
    inviteIntro: 'Make a link and send it yourself, by text or however you like. BookLife sends no email.',
    noteLabel: 'Who is it for?',
    noteHint: 'Only for your list here: “Mum”, “Sam”.',
    inviteSubmit: 'Make an invite link',
    working: 'Making the link…',
    linkHeading: 'The Link to Send',
    linkLabel: 'Link',
    linkJoin: 'Send this to them. It works once, for a week, and is not shown again.',
    linkReset:
      'Send this to them. It sets a new password once, for a week, and signs them out everywhere else.',
    copy: 'Copy the link',
    copied: 'Copied.',
    waitingHeading: 'Links Waiting',
    waitingEmpty: 'No links waiting to be used.',
    joinFor: 'Invite',
    resetFor: 'Reset link for',
    expires: 'Works until',
    cancel: 'Cancel',
    storageHeading: 'Room Left',
    storageOf: 'of',
    storageUsed: 'used, everyone’s writing and pictures together.',
  },
};

/* ------------------------------------------------------------------ The editor (live) */

/** How tense a scene is, 1 to 5. Keys match the API. */
export const tensionLabels: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Calm',
  2: 'Stirring',
  3: 'Rising',
  4: 'Tense',
  5: 'Crisis',
};

/** Where a scene has got to: the stamp on its card (step 29a). Keys match the API. */
export const sceneStatuses: Record<SceneStatus, string> = {
  to_do: 'To Do',
  in_progress: 'In Progress',
  first_draft: 'First Draft',
  revised: 'Revised',
  done: 'Done',
};

/** Every word in the book editor: the rail, the manuscript, the writing page and the outline. */
export const editor = {
  eyebrow: 'The Editor',
  nav: {
    label: 'Parts of the book',
    overview: 'Overview',
    manuscript: 'Manuscript',
    corkboard: 'Corkboard',
    beats: 'Beat Sheet',
  },
  counts: {
    ofTarget: 'of',
    targetWord: 'target',
    noTarget: 'No target length set.',
  },
  /** Step 28a: the book's chapters and scenes down the left, as Scrivener's binder; a drawer on a phone. */
  binder: {
    heading: 'The Book',
    open: 'Chapters and scenes',
    close: 'Close the book',
    loading: 'Opening the book…',
    empty: 'No chapters yet.',
    noScenes: 'No scenes yet',
    addScene: 'Add a scene to',
    /** Before the chapter's name, then "as one": "Read Chapter 2 as one" (step 29b). */
    read: 'Read',
    asOne: 'as one',
    addChapter: 'Add a chapter',
    adding: 'Adding…',
  },
  manuscript: {
    heading: 'The Manuscript',
    intro:
      'Chapters, and the scenes inside them, in reading order. Open a scene to write it; move chapters and scenes with the arrows.',
    loading: 'Opening the manuscript…',
    empty: 'No chapters yet. Add the first one below, and the book begins.',
    noScenes: 'No scenes in this chapter yet.',
    write: 'Write',
    moveUp: 'Move up',
    moveDown: 'Move down',
    edit: 'Edit',
    cancel: 'Cancel',
    save: 'Save',
    saving: 'Saving…',
    titleLabel: 'Title',
    titleHint: 'Optional. An untitled chapter is shown by its number.',
    summaryLabel: 'Summary',
    summaryHint: 'What happens in this chapter, in a line or two.',
    addScene: 'Add a scene',
    addingScene: 'Adding…',
    /** The chapter's scenes one after another, on one page (step 29b). */
    readAsOne: 'Read as one',
    deleteChapter: 'Delete this chapter',
    deleteScene: 'Delete this scene',
    confirmChapter: {
      heading: 'Delete This Chapter for Good?',
      text: 'Its scenes, and every word in them, go with it. This cannot be undone.',
      cancel: 'Keep it',
      confirm: 'Delete it',
      deleting: 'Deleting…',
    },
    confirmScene: {
      heading: 'Delete This Scene for Good?',
      text: 'Every word in it goes with it. This cannot be undone.',
      cancel: 'Keep it',
      confirm: 'Delete it',
      deleting: 'Deleting…',
    },
    add: {
      heading: 'Add a Chapter',
      titleLabel: 'Title',
      titleHint: 'Optional. “Chapter 4” is fine until the right one comes.',
      submit: 'Add the chapter',
      saving: 'Adding…',
    },
    /** Step 27: the whole book as one file, made in the browser. */
    download: {
      heading: 'Download the Manuscript',
      intro:
        'The whole book as one file, to keep a copy or to open in a word processor: every chapter in order, with a break between scenes. Scene titles and the outline stay here.',
      text: 'Plain text (.txt)',
      markdown: 'Markdown (.md)',
      preparing: 'Preparing…',
      made: 'is ready in your downloads.',
    },
  },
  write: {
    back: 'The Manuscript',
    loading: 'Opening the scene…',
    notFound: 'There is no scene at this address. It may have been deleted.',
    titleLabel: 'Scene title',
    titleHint: 'Optional.',
    bodyLabel: 'The scene',
    bodyHint:
      'Plain text; a blank line starts a new paragraph. Your words save themselves a moment after you stop typing.',
    saveNow: 'Save now',
    saving: 'Saving…',
    saved: 'Saved.',
    unsaved: 'Unsaved changes.',
    /** A save failed because the workshop is away; the hook tries again by itself (step 33). */
    retrying: 'Not saved yet. Your words are safe here; trying again shortly.',
    /** Words found in the browser from an earlier visit that the server never got. */
    recover: {
      heading: 'Words Never Saved',
      text: 'Words typed here were never saved to the workshop. They are still here, from',
      restore: 'Restore them',
      discard: 'Discard them',
    },
    previous: 'Previous scene',
    next: 'Next scene',
    about: 'About this scene',
  },
  /**
   * Step 29b: a chapter read as one, as Scrivener's Scrivenings do. Every
   * scene of the chapter one after another on one sheet, each still its own
   * scene, each saving itself.
   */
  chapter: {
    back: 'The Manuscript',
    loading: 'Gathering the chapter…',
    notFound: 'There is no chapter at this address. It may have been deleted.',
    intro:
      'Every scene of the chapter, one after another, as a reader will meet them. Write in any of them; each saves itself a moment after you stop typing.',
    noScenes: 'No scenes in this chapter yet. Add one in the manuscript or the book down the side.',
    openScene: 'On its own',
    sceneBreak: 'Scene break',
    previous: 'Previous chapter',
    next: 'Next chapter',
    neighbours: 'Chapters before and after',
  },
  /**
   * Step 28b: the corkboard, which took the outline's place. Every scene as an
   * index card, moved by dragging (or by the keyboard), coloured down its
   * edge by whose eyes it is seen through; by chapter, or a row per point of view.
   */
  corkboard: {
    heading: 'The Corkboard',
    intro:
      'Every scene as an index card, in the order of the book. Drag a card to move its scene, or pick it up with the keyboard by its handle. The colour down a card’s edge is whose eyes the scene is seen through. Open a card to change it.',
    loading: 'Pinning up the cards…',
    empty: 'Nothing to pin up yet. Add a chapter and a scene in the manuscript first.',
    noScenes: 'No scenes in this chapter yet. Drop a card here to move it in.',
    noPovScenes: 'No scenes through these eyes yet. Drop a card here to give it this point of view.',
    arrange: 'Arrange the cards',
    byChapter: 'By chapter',
    byPov: 'By point of view',
    povIntro:
      'A row for each member of the cast, in the order of the book. Drop a card in another row to change whose eyes the scene is seen through.',
    legend: 'Whose eyes',
    move: 'Move',
    edit: 'Edit',
    close: 'Close',
    unsaid: 'Not yet said',
    noPov: 'No point of view yet',
    write: 'Write this scene',
    /** Read before the stamp's words, so a screen reader hears "Status: First Draft". */
    status: 'Status',
    sceneWord: 'scene',
    scenesWord: 'scenes',
    instructions:
      'To pick up a card, press Space or Enter. Move it with the arrow keys, then press Space or Enter to drop it, or Escape to put it back.',
    /** What a screen reader hears as a card is carried: the scene's name and where it is, never an id. */
    announce: {
      picked: 'Picked up',
      dropped: 'dropped at',
      returned: 'is back where it was.',
    },
  },
  /** The beat sheet: three acts, fifteen beats, the writer's notes and the placement check. */
  beats: {
    heading: 'The Beat Sheet',
    intro:
      'Fifteen turns a three-act story takes, and where each usually falls in the book. Say what happens at each one in your story and pick the scene it happens in; the sheet then says whether it lands where readers expect it. Hover over, or press, the question mark on any beat for what it is and an example.',
    loading: 'Opening the beat sheet…',
    progress: 'beats written about',
    about: 'What this beat is',
    explanation: 'What it is for',
    example: 'For example',
    question: 'Ask yourself',
    usualPlace: 'Usually at',
    noteLabel: 'In this story',
    noteHint: 'What happens at this beat in your book, in your own words.',
    sceneLabel: 'The scene it happens in',
    sceneNone: 'Not chosen yet',
    noScenes: 'No scenes yet. Add a chapter and a scene in the manuscript, and you can tie beats to them.',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
    clear: 'Clear this beat',
    clearing: 'Clearing…',
    placement: {
      onTime: 'On time: the scene falls at {percent}% of the book.',
      early: 'Early by {offBy} points: the scene falls at {percent}% of the book, before the usual {from}%.',
      late: 'Late by {offBy} points: the scene falls at {percent}% of the book, after the usual {to}%.',
      target: 'Measured against your target length.',
      draft: 'Measured against the draft so far.',
      nothing: 'Add words, or a target length on the overview, and the sheet can say where this scene falls.',
      sceneGone: 'The scene chosen for this beat is no longer in the manuscript.',
    },
  },
  /** The form shared by the outline and the writing page. */
  scene: {
    summaryLabel: 'What happens',
    summaryHint: 'The events of the scene, in a few lines.',
    goalLabel: 'What it is for',
    goalHint: 'What this scene must do for the story: reveal, turn, raise the stakes.',
    locationLabel: 'Where',
    locationHint: 'The place, in a few words.',
    povLabel: 'Whose eyes',
    povNone: 'No one in particular',
    tensionLabel: 'Tension',
    tensionNone: 'Not yet said',
    statusLabel: 'Where it has got to',
    statusNone: 'No status yet',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    nothingToSave: 'Nothing has changed.',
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
      { name: 'Characters', blurb: 'Profiles, sketches and a relationship map.', slug: 'characters' },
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
        slug: 'worlds',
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
        blurb:
          'Your work as files you keep, now; manuscript formatting, query letters and submission guidelines later.',
        slug: 'export',
      },
    ],
  },
];

/* ------------------------------------------------------------------ home page */

export const home = {
  eyebrow: 'A Writer’s Workshop',
  headline: 'Grow a Story from a Seed.',
  lede: site.intro,
  primaryCta: { to: '/stories', label: 'Open your stories' },
  secondaryCta: { to: '/about', label: 'See how it works' },
  toolsHeading: 'The Workshop',
  toolsIntro: 'Seven tools to start with. Each one is a small, honest helper, not a ghostwriter.',
  journeyHeading: 'From Seed to Book',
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
    'And it does its work without artificial intelligence. Structure comes from the templates writers have used for decades, and insight from counting and comparing your own words. Nothing you write is sent anywhere.',
  ],
  roadmapHeading: 'The Whole Workshop',
  roadmapIntro:
    'Twenty-two tools, each for a part of the journey. The ones with a page already are linked; the rest are planned.',
};
