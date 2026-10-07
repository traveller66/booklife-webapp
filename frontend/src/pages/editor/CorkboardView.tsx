import {
  closestCenter,
  getFirstCollision,
  MeasuringStrategy,
  pointerWithin,
  rectIntersection,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  type SortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { SceneDetailsForm } from '../../components/SceneDetailsForm';
import { editor, sceneStatuses, tensionLabels } from '../../content/site';
import { listCharacters, type Character } from '../../lib/characters';
import {
  bookNumbers,
  chapterMove,
  columnOf,
  columnsByChapter,
  columnsByPov,
  moveAcross,
  moveWithin,
  povColour,
  povMove,
  povOf,
  type Columns,
} from '../../lib/corkboard';
import { describeError } from '../../lib/describe-error';
import {
  chapterLabel,
  isSceneStatus,
  isTension,
  reorderScenes,
  sceneLabel,
  updateScene,
  withScene,
  type ManuscriptChapter,
  type SceneStatus,
  type SceneSummary,
} from '../../lib/manuscript';
import { describeWords } from '../../lib/words';
import { useEditor } from './context';
import styles from './CorkboardView.module.css';

const copy = editor.corkboard;

/** The board's eight point-of-view colours, as classes (so no colour is ever an inline style). */
const POV_CLASSES = [
  styles.pov0,
  styles.pov1,
  styles.pov2,
  styles.pov3,
  styles.pov4,
  styles.pov5,
  styles.pov6,
  styles.pov7,
];
const povClass = (colour: number | null) => (colour === null ? styles.povNone : POV_CLASSES.at(colour));

/** One ink for each status, so the stamp says where a scene has got to at a glance (step 29a). */
const STAMP_CLASSES: Record<SceneStatus, string | undefined> = {
  to_do: styles.toDo,
  in_progress: styles.inProgress,
  first_draft: styles.firstDraft,
  revised: styles.revised,
  done: styles.done,
};

/**
 * Every drop target measured afresh throughout a drag (cards move between columns as they are
 * carried); one object for the board's life, since a new one each render would measure forever.
 */
const MEASURING = { droppable: { strategy: MeasuringStrategy.Always } };

/** On the point-of-view board a row keeps the book's order: the cards make no room while one is carried. */
const keepOrder: SortingStrategy = () => null;

/**
 * The corkboard, as Scrivener's: every scene as an index card under its
 * chapter, in the order of the book, numbered through it. A card is moved by
 * dragging its handle, or by picking it up with the keyboard; a drop in
 * another chapter moves the scene there. The pin and the edge are coloured by
 * whose eyes the scene is seen through. "By point of view" lays the cards out
 * a row per member of the cast instead; a card dropped in another row takes
 * that point of view. A card opens to change its outline, as the outline it
 * replaced did, or to the writing page.
 */
export function CorkboardView() {
  const { story, manuscript, reload, setChapters } = useEditor();
  const [params, setParams] = useSearchParams();
  const byPov = params.get('by') === 'pov';
  const [cast, setCast] = useState<Character[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listCharacters(story.id)
      .then((characters) => {
        if (!cancelled) setCast(characters);
      })
      .catch(() => {
        // Without the cast every card shows "no point of view yet"; the board still works.
      });
    return () => {
      cancelled = true;
    };
  }, [story.id]);

  const arrange = (pov: boolean) => {
    setEditing(null);
    setParams(pov ? { by: 'pov' } : {}, { replace: true });
  };

  return (
    <section className={styles.view} aria-labelledby="corkboard-heading">
      <header className={`mist ${styles.head}`}>
        <h2 id="corkboard-heading">{copy.heading}</h2>
        <p className={styles.intro}>{byPov ? copy.povIntro : copy.intro}</p>
      </header>

      <div className={styles.arrange} role="group" aria-label={copy.arrange}>
        <button type="button" className={styles.choice} aria-pressed={!byPov} onClick={() => arrange(false)}>
          <Icon name="list" size={18} />
          {copy.byChapter}
        </button>
        <button type="button" className={styles.choice} aria-pressed={byPov} onClick={() => arrange(true)}>
          <Icon name="eye" size={18} />
          {copy.byPov}
        </button>
      </div>

      {problem ? (
        <p className="alert" role="alert">
          {problem}
        </p>
      ) : null}
      {manuscript.state === 'loading' ? (
        <p className={`mist ${styles.quiet}`} role="status">
          {copy.loading}
        </p>
      ) : null}
      {manuscript.state === 'failed' ? (
        <div className={`alert ${styles.failed}`} role="alert">
          <p>{manuscript.message}</p>
          {manuscript.retry ? (
            <button type="button" className="btn btn-secondary" onClick={() => void reload()}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {manuscript.state === 'ready' && manuscript.chapters.length === 0 ? (
        <p className={`mist ${styles.quiet}`}>
          {copy.empty} <Link to={`/stories/${story.id}/manuscript`}>{editor.nav.manuscript}</Link>
        </p>
      ) : null}
      {manuscript.state === 'ready' && manuscript.chapters.length > 0 ? (
        <Board
          storyId={story.id}
          chapters={manuscript.chapters}
          cast={cast}
          byPov={byPov}
          editing={editing}
          onEdit={(id) => setEditing((current) => (current === id ? null : id))}
          onSaved={(saved) => {
            setChapters(withScene(manuscript.chapters, saved));
            setEditing(null);
          }}
          reload={reload}
          onProblem={setProblem}
        />
      ) : null}
    </section>
  );
}

interface BoardProps {
  storyId: string;
  chapters: ManuscriptChapter[];
  cast: Character[];
  byPov: boolean;
  editing: string | null;
  onEdit(id: string): void;
  onSaved(scene: SceneSummary): void;
  reload(): Promise<void>;
  onProblem(message: string | null): void;
}

function Board({ storyId, chapters, cast, byPov, editing, onEdit, onSaved, reload, onProblem }: BoardProps) {
  const base = useMemo(
    () => (byPov ? columnsByPov(chapters, cast) : columnsByChapter(chapters)),
    [byPov, chapters, cast],
  );
  // While a card is carried, the board shows the columns as they would be if it were dropped now.
  const [working, setWorking] = useState<Columns | null>(null);
  const workingRef = useRef<Columns | null>(null);
  const startRef = useRef<Columns>(base);
  const [carried, setCarried] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const columns = working ?? base;

  const show = (next: Columns | null) => {
    workingRef.current = next;
    setWorking(next);
  };

  const scenes = useMemo(
    () =>
      new Map(
        chapters.flatMap((chapter) =>
          chapter.scenes.map(
            (scene, index) => [scene.id, { scene, name: sceneLabel(scene, index) }] as const,
          ),
        ),
      ),
    [chapters],
  );
  const numbers = useMemo(() => bookNumbers(chapters), [chapters]);
  // Colours go by when a character joined the cast, so a newcomer never changes anyone else's.
  const palette = useMemo(
    () => [...cast].sort((x, y) => x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id)),
    [cast],
  );
  const nameOf = (characterId: string | null) => cast.find((c) => c.id === characterId)?.name ?? null;
  const columnName = (column: string) => {
    if (byPov) return nameOf(povOf(column)) ?? copy.noPov;
    const index = chapters.findIndex((c) => c.id === column);
    return index < 0 ? '' : chapterLabel(chapters[index]!, index);
  };

  // What a card is over, after dnd-kit's own pattern for several lists: whatever is under the
  // pointer (or, for the keyboard, which has none, whatever the card overlaps); in a column with
  // cards, the nearest of them; and when nothing is, the last answer, so a card just moved into
  // another column does not flicker back while the board settles around it.
  const lastOver = useRef<UniqueIdentifier | null>(null);
  const movedAcross = useRef(false);
  useEffect(() => {
    requestAnimationFrame(() => {
      movedAcross.current = false;
    });
  }, [working]);
  const collide: CollisionDetection = (args) => {
    const items = (workingRef.current ?? base).items;
    const under = pointerWithin(args);
    let overId = getFirstCollision(under.length > 0 ? under : rectIntersection(args), 'id');
    if (overId != null) {
      const inside = items[String(overId)];
      if (inside && inside.length > 0)
        overId =
          closestCenter({
            ...args,
            droppableContainers: args.droppableContainers.filter(
              (c) => c.id !== overId && inside.includes(String(c.id)),
            ),
          })[0]?.id ?? overId;
      lastOver.current = overId;
      return [{ id: overId }];
    }
    if (movedAcross.current) lastOver.current = args.active.id;
    return lastOver.current != null ? [{ id: lastOver.current }] : [];
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const cardName = (id: UniqueIdentifier) => scenes.get(String(id))?.name ?? '';
  const where = (overId: UniqueIdentifier) => {
    const id = String(overId);
    const column = columnOf(workingRef.current ?? base, id);
    if (!column) return '';
    return id === column ? columnName(column) : `${cardName(id)}, ${columnName(column)}`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `${copy.announce.picked} ${cardName(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${cardName(active.id)}: ${where(over.id)}.` : `${cardName(active.id)}.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `${cardName(active.id)} ${copy.announce.dropped} ${where(over.id)}.`
        : `${cardName(active.id)} ${copy.announce.returned}`,
    onDragCancel: ({ active }) => `${cardName(active.id)} ${copy.announce.returned}`,
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    startRef.current = base;
    show(base);
    setCarried(String(active.id));
    onProblem(null);
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (byPov || !over || !workingRef.current) return;
    const next = moveAcross(workingRef.current, String(active.id), String(over.id));
    if (next !== workingRef.current) {
      movedAcross.current = true;
      show(next);
    }
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    const id = String(active.id);
    const start = startRef.current;
    setCarried(null);
    try {
      if (byPov) {
        const plan = povMove(start, over ? columnOf(start, String(over.id)) : null, id);
        if (!plan) return;
        setBusy(true);
        await updateScene(id, { povCharacterId: plan.pov });
      } else {
        const end = over ? moveWithin(workingRef.current ?? start, id, String(over.id)) : start;
        show(end);
        const plan = chapterMove(start, end, id);
        if (!plan) return;
        setBusy(true);
        if (plan.from !== plan.to) await updateScene(id, { chapterId: plan.to });
        await reorderScenes(plan.to, plan.order);
      }
      await reload();
    } catch (error) {
      onProblem(describeError(error));
      await reload().catch(() => undefined);
    } finally {
      show(null);
      setBusy(false);
    }
  };

  const onDragCancel = () => {
    setCarried(null);
    show(null);
  };

  const used = new Set(chapters.flatMap((c) => c.scenes.map((s) => s.povCharacterId)));
  const carriedScene = carried ? scenes.get(carried) : undefined;

  return (
    <div className={styles.board} data-carrying={carried ? '' : undefined}>
      {!byPov && cast.some((c) => used.has(c.id)) ? (
        <ul className={styles.legend} aria-label={copy.legend}>
          {cast
            .filter((c) => used.has(c.id))
            .map((c) => (
              <li key={c.id}>
                <span
                  className={`${styles.swatch} ${povClass(povColour(palette, c.id))}`}
                  aria-hidden="true"
                />
                {c.name}
              </li>
            ))}
          {used.has(null) ? (
            <li>
              <span className={`${styles.swatch} ${styles.povNone}`} aria-hidden="true" />
              {copy.noPov}
            </li>
          ) : null}
        </ul>
      ) : null}

      <DndContext
        sensors={sensors}
        collisionDetection={collide}
        measuring={MEASURING}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={(event) => void onDragEnd(event)}
        onDragCancel={onDragCancel}
        accessibility={{ announcements, screenReaderInstructions: { draggable: copy.instructions } }}
      >
        {columns.order.map((column) => {
          const items = columns.items[column]!;
          const chapterIndex = chapters.findIndex((c) => c.id === column);
          const chapter = chapterIndex < 0 ? null : chapters[chapterIndex]!;
          const pov = povOf(column);
          return (
            <Column
              key={column}
              id={column}
              items={items}
              strategy={byPov ? keepOrder : rectSortingStrategy}
              empty={byPov ? copy.noPovScenes : copy.noScenes}
              heading={
                byPov ? (
                  <>
                    <span
                      className={`${styles.swatch} ${povClass(povColour(palette, pov))}`}
                      aria-hidden="true"
                    />
                    {columnName(column)}
                    <span className="visually-hidden">, </span>
                    <span className={styles.count}>
                      {`${items.length} ${items.length === 1 ? copy.sceneWord : copy.scenesWord}`}
                    </span>
                  </>
                ) : (
                  // "Chapter 1: The Turning" to a screen reader; an untitled chapter is just "Chapter 3".
                  <>
                    {chapter?.title.trim() ? (
                      <>
                        <span className="eyebrow">Chapter {chapterIndex + 1}</span>
                        <span className="visually-hidden">: </span>
                      </>
                    ) : null}
                    {columnName(column)}
                  </>
                )
              }
              summary={chapter?.summary ?? ''}
            >
              {items.map((id) => {
                const found = scenes.get(id);
                if (!found) return null;
                const { scene, name } = found;
                return (
                  <Card
                    key={id}
                    storyId={storyId}
                    scene={scene}
                    name={name}
                    number={numbers.get(id) ?? 0}
                    povName={nameOf(scene.povCharacterId)}
                    colour={povColour(palette, scene.povCharacterId)}
                    cast={cast}
                    editing={editing === id}
                    locked={busy}
                    onEdit={() => onEdit(id)}
                    onSaved={onSaved}
                  />
                );
              })}
            </Column>
          );
        })}
        <DragOverlay dropAnimation={null}>
          {carriedScene ? (
            <div
              className={`${styles.card} ${styles.lifted} ${povClass(povColour(palette, carriedScene.scene.povCharacterId))}`}
            >
              <div className={styles.cardHead}>
                <span className={styles.number}>{numbers.get(carriedScene.scene.id)}</span>
                <span className={styles.cardTitle}>{carriedScene.name}</span>
              </div>
              <p className={carriedScene.scene.summary ? styles.synopsis : styles.unsaid}>
                {carriedScene.scene.summary || copy.unsaid}
              </p>
              <Stamp status={carriedScene.scene.status} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function Column({
  id,
  items,
  strategy,
  empty,
  heading,
  summary,
  children,
}: {
  id: string;
  items: string[];
  strategy: SortingStrategy;
  empty: string;
  heading: ReactNode;
  summary: string;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const headingId = `cork-${id}`;
  return (
    <section className={styles.column} aria-labelledby={headingId}>
      <h3 id={headingId} className={`mist ${styles.columnTitle}`}>
        {heading}
      </h3>
      {summary ? <p className={`mist ${styles.columnSummary}`}>{summary}</p> : null}
      <SortableContext id={id} items={items} strategy={strategy}>
        <ol ref={setNodeRef} className={isOver ? `${styles.cork} ${styles.over}` : styles.cork}>
          {children}
          {items.length === 0 ? <li className={styles.empty}>{empty}</li> : null}
        </ol>
      </SortableContext>
    </section>
  );
}

function Card({
  storyId,
  scene,
  name,
  number,
  povName,
  colour,
  cast,
  editing,
  locked,
  onEdit,
  onSaved,
}: {
  storyId: string;
  scene: SceneSummary;
  name: string;
  number: number;
  povName: string | null;
  colour: number | null;
  cast: Character[];
  editing: boolean;
  locked: boolean;
  onEdit(): void;
  onSaved(scene: SceneSummary): void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({
      id: scene.id,
      disabled: editing || locked,
    });
  const tension = scene.tension !== null && isTension(scene.tension) ? scene.tension : null;
  const classes = [
    styles.card,
    povClass(colour),
    editing ? styles.editing : '',
    isDragging ? styles.placeholder : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <li
      ref={setNodeRef}
      className={classes}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <div className={styles.cardHead}>
        <span className={styles.number}>{number}</span>
        <h4 className={styles.cardTitle}>{name}</h4>
        <button
          ref={setActivatorNodeRef}
          type="button"
          className={styles.handle}
          aria-label={`${copy.move}: ${name}`}
          {...attributes}
          {...listeners}
        >
          <Icon name="grip" size={20} />
        </button>
      </div>
      {editing ? (
        <SceneDetailsForm scene={scene} cast={cast} onSaved={onSaved} />
      ) : (
        <>
          <p className={scene.summary ? styles.synopsis : styles.unsaid}>{scene.summary || copy.unsaid}</p>
          <p className={styles.meta}>
            <span>{povName ?? copy.noPov}</span>
            {scene.location ? <span>{scene.location}</span> : null}
            {tension ? <span>{tensionLabels[tension]}</span> : null}
            <span>{describeWords(scene.wordCount)}</span>
          </p>
        </>
      )}
      <div className={styles.tools}>
        <Link to={`/stories/${storyId}/write/${scene.id}`} className={styles.tool}>
          <Icon name="pen" size={16} />
          {copy.write}
        </Link>
        <button
          type="button"
          className={styles.tool}
          aria-expanded={editing}
          aria-label={`${editing ? copy.close : copy.edit}: ${name}`}
          onClick={onEdit}
        >
          <Icon name={editing ? 'close' : 'list'} size={16} />
          {editing ? copy.close : copy.edit}
        </button>
        <Stamp status={scene.status} />
      </div>
    </li>
  );
}

/** Where the scene has got to, stamped in the card's corner as Scrivener does; nothing until the writer says. */
function Stamp({ status }: { status: SceneSummary['status'] }) {
  if (status === null || !isSceneStatus(status)) return null;
  return (
    <span className={`${styles.stamp} ${STAMP_CLASSES[status] ?? ''}`}>
      <span className="visually-hidden">{copy.status}: </span>
      {sceneStatuses[status]}
    </span>
  );
}
