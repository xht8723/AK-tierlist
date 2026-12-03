import { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import brandIcon from './arknights-icon.jpg';
import { StoryActions, TierSettings } from './board-dialogs';
import { useCatalog } from './catalog';
import { useBoardDrag } from './drag';
import { Dialog, ScopeDialog, StoryCard, tierStyle } from './components';
import { Icon } from './icons';
import { catalogDate, defaultTierName, moveStory, moveTier, nextTierNumber, reorderTier, tierColors, tierName, title, visibleStory } from './model';
import type { Drop, Manifest, Story, Tier } from './model';
import { BoardFiles } from './board-files';
import { ShareDialog } from './share-dialog';
import { LanguageProvider, useLanguage } from './language';
import { useBoard } from './use-board';
import './style.css';

const storyOrder = (a: Story, b: Story) =>
  (b.periods[0]?.start ?? 0) - (a.periods[0]?.start ?? 0) || a.id.localeCompare(b.id);
const searchText = (value: string) => value.normalize('NFKC').toLowerCase();
const cardClickDelay = 320;
type BoardDialog = { type: 'scope' | 'share' | 'clear' } | { type: 'story' | 'tier'; id: string };

function Masthead({ languageSelector, children }: { languageSelector: ReactNode; children?: ReactNode }) {
  const { t } = useLanguage();
  return <header className="masthead">
    <div className="masthead-content">
      <h1 className="identity"><img className="brand-icon" src={brandIcon} width="36" height="36" alt=""/>{t.site}</h1>
      {children}
      {languageSelector}
    </div>
  </header>;
}

function Board({ manifest, categories, loadScope, languageSelector }: {
  manifest: Manifest; categories: Record<string, Story[]>;
  loadScope: (ids: Set<string>, signal: AbortSignal) => Promise<void>;
  languageSelector: ReactNode;
}) {
  const { locale, t } = useLanguage();
  const { board, setBoard, status } = useBoard(manifest.defaultCategories);
  const { tiers, level } = board;
  const { showDates } = board.exportPreferences;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [dialog, setActiveDialog] = useState<BoardDialog>();
  const cardClick = useRef<number>(undefined);
  const [announcement, setAnnouncement] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [scopeFailed, setScopeFailed] = useState(false);
  useEffect(() => () => window.clearTimeout(cardClick.current), []);
  const stories = useMemo(() => new Map(Object.values(categories).flat().map(story => [story.id, story])), [categories]);
  const types = useMemo(() => new Map(manifest.categories.map(category => [category.id, category])), [manifest]);
  const standalone = useMemo(() => manifest.categories.filter(({ id, children }) =>
    !children || manifest.defaultCategories.includes(id)).map(category => category.id), [manifest]);
  const scope = useMemo(() => {
    const known = board.categories.filter(id => types.has(id));
    return new Set(known.length ? known : manifest.defaultCategories);
  }, [board.categories, types, manifest]);
  const scopePending = [...scope].some(id => !categories[id]);
  useEffect(() => {
    if (!scopePending) return;
    const request = new AbortController();
    loadScope(scope, request.signal).then(() => {
      if (!request.signal.aborted) setScopeFailed(false);
    }).catch(() => {
      if (!request.signal.aborted) setScopeFailed(true);
    });
    return () => request.abort();
  }, [scope, scopePending, loadScope, loadAttempt]);
  const visible = useMemo(() => [...stories.values()]
    .filter(story => visibleStory(story, scope, standalone, level)), [stories, scope, standalone, level]);
  const visibleIds = useMemo(() => new Set(visible.map(story => story.id)), [visible]);
  const rankedTiers = useMemo(() => tiers.map(tier => ({
    tier, stories: tier.stories.filter(id => visibleIds.has(id)).map(id => stories.get(id)!),
  })), [tiers, visibleIds, stories]);
  const rankedIds = useMemo(() => new Set(tiers.flatMap(tier => tier.stories)), [tiers]);
  const newIds = useMemo(() => new Set(board.newStoryIds), [board.newStoryIds]);
  const ranked = rankedTiers.reduce((total, tier) => total + tier.stories.length, 0);
  const hidden = rankedIds.size - ranked;
  const normalizedQuery = searchText(query).trim();
  const poolCandidates = useMemo(() => visible.filter(story => {
    if (filter && story.category !== filter) return false;
    if (!normalizedQuery) return true;
    const parent = story.parentId && stories.get(story.parentId);
    return [story.title.zh, story.title.en, parent ? parent.title.zh : null, parent ? parent.title.en : null]
      .some(value => value && searchText(value).includes(normalizedQuery));
  }).sort(storyOrder), [visible, filter, stories, normalizedQuery]);
  const cardsById = useMemo(() => new Map(visible.map(story => [story.id,
    <StoryCard key={story.id} story={story} category={types.get(story.category)!}
      parent={story.parentId ? stories.get(story.parentId) : undefined} showDates={showDates} markedNew={newIds.has(story.id)}/>,
  ])), [visible, types, stories, showDates, newIds]);
  function setTiers(change: (current: Tier[]) => Tier[]) {
    setBoard(current => {
      const next = change(current.tiers);
      return next === current.tiers ? current : { ...current, tiers: next };
    });
  }

  function setDialog(next?: BoardDialog) {
    window.clearTimeout(cardClick.current);
    setActiveDialog(next);
  }

  function toggleNew(story: Story) {
    const name = title(story, locale);
    setBoard(current => ({
      ...current,
      newStoryIds: current.newStoryIds.includes(story.id)
        ? current.newStoryIds.filter(id => id !== story.id)
        : [...current.newStoryIds, story.id],
    }));
    setAnnouncement(newIds.has(story.id) ? t.removedNew(name) : t.markedNew(name));
  }

  function move(story: Story, drop: Drop, closeDialog = false) {
    const moved = moveStory(tiers, story.id, drop);
    if (moved !== tiers) {
      setTiers(current => current === tiers ? moved : moveStory(current, story.id, drop));
      const destination = tiers.find(tier => tier.id === drop.tierId);
      setAnnouncement(destination ? t.moved(title(story, locale), tierName(destination, locale)) : t.returned(title(story, locale)));
    }
    if (closeDialog) {
      setDialog(undefined);
      requestAnimationFrame(() => {
        const card = document.querySelector<HTMLElement>('[data-story="' + CSS.escape(story.id) + '"]');
        (card ?? document.querySelector<HTMLElement>('#story-search'))?.focus({ preventScroll: true });
      });
    }
  }

  const { drag, start, clickAfterDrag } = useBoardDrag(({ kind, id }, drop) => {
    if (kind === 'tier') {
      const reordered = moveTier(tiers, id, drop.tierId, drop.after);
      if (reordered === tiers) return;
      setTiers(current => moveTier(current, id, drop.tierId, drop.after));
      const index = reordered.findIndex(tier => tier.id === id);
      setAnnouncement(t.tierMoved(tierName(reordered[index], locale), index + 1));
      return;
    }
    const story = stories.get(id);
    if (story) move(story, drop);
  });
  const draggedId = drag?.id;
  const dragKind = drag?.kind;
  const target = drag?.target;
  const previewTiers = useMemo(() => {
    if (!draggedId || !target) return tiers;
    return dragKind === 'tier' ? moveTier(tiers, draggedId, target.tierId, target.after) : moveStory(tiers, draggedId, target);
  }, [tiers, draggedId, dragKind, target]);
  const previewCardId = dragKind === 'story' ? draggedId : undefined;
  const renderedCards = useMemo(() => {
    const card = previewCardId && cardsById.get(previewCardId);
    if (!card) return cardsById;
    const result = new Map(cardsById);
    result.set(previewCardId, cloneElement(card, { dropPreview: true }));
    return result;
  }, [cardsById, previewCardId]);
  const rankedCards = useMemo(() => previewTiers.map(tier => ({
    tier, cards: tier.stories.map(id => renderedCards.get(id)),
  })), [previewTiers, renderedCards]);
  const previewRankedIds = useMemo(() => previewTiers === tiers || dragKind !== 'story' ? rankedIds :
    new Set(previewTiers.flatMap(tier => tier.stories)), [tiers, previewTiers, dragKind, rankedIds]);
  const poolCards = useMemo(() => poolCandidates.filter(story => !previewRankedIds.has(story.id))
    .map(story => renderedCards.get(story.id)), [poolCandidates, previewRankedIds, renderedCards]);

  function cardAt(event: PointerEvent | MouseEvent) {
    return (event.target as Element).closest<HTMLButtonElement>('button[data-story]');
  }

  function addTier() {
    const number = nextTierNumber(tiers);
    const next = {
      id: crypto.randomUUID(),
      name: defaultTierName(number, 'en'),
      defaultLabel: number,
      color: tierColors[tiers.length % tierColors.length],
      stories: [],
    };
    setTiers(current => [...current, next]);
    setDialog({ type: 'tier', id: next.id });
  }

  function close() {
    setDialog(undefined);
  }

  function editTier(updated: Tier) {
    setTiers(current => current.map(tier => tier.id === updated.id ? updated : tier));
    close();
  }

  const editedTier = dialog?.type === 'tier' ? tiers.find(tier => tier.id === dialog.id) : undefined;
  const selectedStory = dialog?.type === 'story' ? stories.get(dialog.id) : undefined;
  const draggedTierId = dragKind === 'tier' ? draggedId : undefined;
  const storyDestination = dragKind === 'story' ? target?.tierId : undefined;

  return <>
    <Masthead languageSelector={languageSelector}>
      <BoardFiles board={board} status={status} announce={setAnnouncement} shareAction={
        <button type="button" className="button primary" disabled={scopePending || !tiers.length} aria-haspopup="dialog"
          onClick={() => setDialog({ type: 'share' })}>{t.exportJpg}</button>
      } onImport={imported => {
        setBoard(imported);
        setScopeFailed(false);
        setQuery('');
        setFilter('');
        setLoadAttempt(attempt => attempt + 1);
      }}/>
    </Masthead>
    <main className="workspace" data-show-dates={showDates || undefined}>
      <div className="workspace-columns" data-dragging={dragKind} onPointerDown={event => {
        window.clearTimeout(cardClick.current);
        const card = cardAt(event);
        if (card?.dataset.story) {
          start(event, { kind: 'story', id: card.dataset.story }, card);
        } else if (!(event.target as Element).closest('button')) {
          const label = (event.target as Element).closest<HTMLElement>('[data-tier-handle]');
          if (label?.dataset.tierHandle) start(event, { kind: 'tier', id: label.dataset.tierHandle }, label);
        }
      }} onClick={event => {
        const id = cardAt(event)?.dataset.story;
        if (!id || clickAfterDrag()) return;
        if (event.detail === 0) {
          setDialog({ type: 'story', id });
        } else if (event.detail === 1) {
          // Let the second click cancel the single-click menu before it captures focus.
          cardClick.current = window.setTimeout(() => setDialog({ type: 'story', id }), cardClickDelay);
        }
      }} onDoubleClick={event => {
        const id = cardAt(event)?.dataset.story;
        const story = id ? stories.get(id) : undefined;
        if (!story || clickAfterDrag()) return;
        window.clearTimeout(cardClick.current);
        toggleNew(story);
      }}>
        <section className="board" id="board" aria-label={t.board}>
          <a className="button mobile-pool" href="#pool">{t.stories}</a>
          {scopePending && (scopeFailed
            ? <div className="scope-notice"><p role="alert">{t.restoredError}</p>
                <button type="button" className="button" onClick={() => {
                  setScopeFailed(false);
                  setLoadAttempt(value => value + 1);
                }}>{t.retry}</button></div>
            : <p className="sr-only" role="status">{t.loadingStories}</p>)}
          {hidden > 0 && <p className="sr-only" role="status">{t.hidden(hidden)}</p>}
          <div className="tiers">
            {rankedCards.map(({ tier, cards }) => {
              const label = tierName(tier, locale);
              return <div className="tier-row" key={tier.id} style={{
                minHeight: drag?.source?.tierId === tier.id ? drag.source.height : undefined,
              }} role="group" aria-label={t.tier(label)}
                data-tier-row={tier.id} data-tier-preview={draggedTierId === tier.id || undefined}>
                <div className="tier-label" style={tierStyle(tier)} data-tier-handle={tier.id} data-drop-zone={tier.id} title={t.dragTier}>
                  <span className="tier-name" data-long={label.length > 3 || undefined}>{label}</span>
                  <button type="button" className="tier-settings" aria-label={t.edit(label)} aria-haspopup="dialog"
                    onClick={() => setDialog({ type: 'tier', id: tier.id })}><Icon name="dots" size={19}/></button>
                </div>
                <div className="tier-content" data-drop-zone={tier.id} data-drop-active={storyDestination === tier.id || undefined}>
                  <div className="tier-cards">{cards}</div>
                </div>
              </div>;
            })}
          </div>
          <div className="board-footer">
            <button type="button" className="add-tier button" onClick={addTier}><Icon name="plus"/> {t.addTier}</button>
            <span className="ranked-count" title={t.rankedLabel(ranked, visible.length)}>
              <span aria-hidden="true">{ranked}/{visible.length}</span>
              <span className="sr-only">{t.rankedLabel(ranked, visible.length)}</span>
            </span>
            <button type="button" className="icon-button clear-rankings" disabled={!rankedIds.size}
              title={t.clearRankings} aria-label={t.clearRankings} aria-haspopup="dialog"
              onClick={() => setDialog({ type: 'clear' })}><Icon name="trash" size={16}/></button>
          </div>
        </section>

        <aside className="pool" id="pool" aria-label={t.unrankedStories} data-drop-zone="pool" data-drop-active={storyDestination === 'pool' || undefined}>
          <div className="pool-filters">
            <label className="search"><Icon name="search" size={17}/>
              <input type="search" id="story-search" aria-label={t.search} placeholder={t.search}
                value={query} onChange={event => setQuery(event.target.value)}/>
            </label>
            <label className="category-select">
              <select aria-label={t.filter} value={filter}
                onChange={event => setFilter(event.target.value)}>
                <option value="">{t.allCategories}</option>
                {manifest.categories.filter(category => scope.has(category.id)).map(category =>
                  <option key={category.id} value={category.id}>{category.title[locale]}</option>)}
              </select>
              <Icon name="chevron" size={15}/>
            </label>
            <button type="button" className="button scope-button" aria-haspopup="dialog"
              onClick={() => setDialog({ type: 'scope' })}>{t.scope}</button>
            <a href="#board" className="back-to-board">{t.boardLink}</a>
          </div>
          <div className="pool-scroll" data-pool-scroll>
            {poolCards.length > 0 ? <div className="pool-cards">{poolCards}</div> :
              <p className="empty-pool">{scopePending && !scopeFailed ? t.loadingStories :
                visible.length > ranked ? normalizedQuery ? t.searchEmpty : t.filterEmpty : t.poolEmpty}</p>}
          </div>
        </aside>
      </div>
      {manifest.publication && <footer className="catalog-footer">
        <span>{t.catalogUpdated(catalogDate(manifest.publication.updatedAt, locale))}</span>
        <a href={manifest.publication.workflow}>{t.updateHistory}</a>
      </footer>}
      <p className="sr-only" aria-live="polite">{announcement}</p>
      {dialog?.type === 'share' && <ShareDialog tiers={rankedTiers} stories={stories} categories={types}
        showDates={showDates} newStoryIds={newIds} onClose={close}/>}
      {dialog?.type === 'clear' && <Dialog heading={t.clearRankings} onClose={close}>
        <p>{t.clearPrompt}</p>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={close}>{t.cancel}</button>
          <button type="button" className="button danger" onClick={() => {
            setTiers(current => current.map(tier => tier.stories.length ? { ...tier, stories: [] } : tier));
            setAnnouncement(t.rankingsCleared);
            close();
            requestAnimationFrame(() => document.querySelector<HTMLElement>('.add-tier')?.focus({ preventScroll: true }));
          }}>{t.clearRankings}</button>
        </div>
      </Dialog>}
      {dialog?.type === 'scope' && <ScopeDialog manifest={manifest} scope={scope} level={level} showDates={showDates} onClose={close}
        onApply={async (ids, nextLevel, nextShowDates, signal) => {
          await loadScope(ids, signal);
          if (signal.aborted) return;
          setBoard(current => ({
            ...current, categories: [...ids, ...current.categories.filter(id => !types.has(id))], level: nextLevel,
            exportPreferences: { ...current.exportPreferences, showDates: nextShowDates },
          }));
          if (!ids.has(filter)) setFilter('');
          close();
        }}/>}
      {editedTier && <TierSettings tier={editedTier} tiers={tiers} close={close} save={editTier}
        reorder={direction => setTiers(current => reorderTier(current, editedTier.id, direction))}
        remove={() => {
          setTiers(current => current.filter(tier => tier.id !== editedTier.id));
          setAnnouncement(t.deleted(tierName(editedTier, locale)));
          close();
          requestAnimationFrame(() => document.querySelector<HTMLElement>('.add-tier')?.focus());
        }}/>}
      {selectedStory && <StoryActions story={selectedStory}
        parent={selectedStory.parentId ? stories.get(selectedStory.parentId) : undefined}
        markedNew={newIds.has(selectedStory.id)} toggleNew={() => { toggleNew(selectedStory); close(); }}
        manifest={manifest} tiers={tiers} visibleIds={visibleIds} showDates={showDates} close={close} move={move}/>}
    </main>
  </>;
}

function App({ languageSelector }: { languageSelector: ReactNode }) {
  const { t } = useLanguage();
  const { manifest, categories, loadScope, error, retry } = useCatalog();
  if (manifest) return <Board manifest={manifest} categories={categories} loadScope={loadScope} languageSelector={languageSelector}/>;
  return <>
    <Masthead languageSelector={languageSelector}/>
    <main className="load-state">
      {error ? <><p role="alert">{t.catalogError}</p><button className="button" onClick={retry}>{t.retry}</button></> :
        <p role="status">{t.loadingCatalog}</p>}
    </main>
  </>;
}

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>{selector => <App languageSelector={selector}/>}</LanguageProvider>,
);
