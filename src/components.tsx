import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import newBadge from './new-badge-gold.png';
import type { Category, Manifest, RankingLevel, Story, Tier } from './model';
import { categoryColors, storyDate, tierInk, title } from './model';
import { storyImage } from './catalog';
import { Icon } from './icons';
import { useLanguage } from './language';

export function Dialog({ heading, onClose, children, className }: {
  heading: string; onClose: () => void; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  const { t } = useLanguage();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <dialog ref={ref} className={className} aria-labelledby={label} onCancel={event => {
    event.preventDefault();
    onClose();
  }}>
    <div className="dialog-header">
      <h2 id={label}>{heading}</h2>
      <button type="button" className="icon-button" aria-label={t.close} onClick={onClose}><Icon name="close"/></button>
    </div>
    <div className="dialog-body">{children}</div>
  </dialog>;
}

export function StoryCard({ story, parent, category, showDates, markedNew, dropPreview }: {
  story: Story; parent?: Story; category: Category; showDates: boolean; markedNew: boolean; dropPreview?: boolean;
}) {
  const { locale, t } = useLanguage();
  const dates = showDates ? storyDate(story, parent, locale) : null;
  const [failedCover, setFailedCover] = useState<string>();
  const hasCover = Boolean(story.cover && story.cover !== failedCover);
  const label = t.actions(title(story, locale) + (parent ? ' · ' + title(parent, locale) : ''));
  return <button type="button" className="story-card" data-story={story.id} data-cover={hasCover || undefined}
    data-new={markedNew || undefined} data-card-preview={dropPreview || undefined}
    style={{ '--category-color': categoryColors[category.id] } as CSSProperties}
    aria-label={markedNew ? label + ' · ' + t.newMark : label}
    aria-haspopup="dialog" onDragStart={event => event.preventDefault()}>
    <span className="card-visual">
      <img className="card-art" src={storyImage(story, !hasCover)} alt="" loading="lazy" decoding="async"
        width={hasCover ? undefined : 300} height={hasCover ? undefined : 180} draggable={false}
        onError={hasCover ? () => setFailedCover(story.cover) : undefined}/>
      <span className="card-category">{category.title[locale]}</span>
      <span className="card-drag-area" data-touch-drag aria-hidden="true"/>
    </span>
    <span className="card-copy">
      <span className="card-title" title={title(story, locale)}
        lang={locale === 'en' && story.title.en ? 'en' : 'zh-Hans'}>{title(story, locale)}</span>
      {parent && <span className="card-parent" title={title(parent, locale)}>{title(parent, locale)}</span>}
      {dates && <span className="card-date" title={(dates.inherited ? t.collectionDates : t.releaseDates) + ' · ' + dates.date}>
        {dates.inherited ? t.collection + ' · ' : ''}{dates.date}
      </span>}
    </span>
    {markedNew && <img className="card-new-badge" src={newBadge} alt="" width="46" height="23" draggable={false}/>}
  </button>;
}

export function ScopeDialog({ manifest, scope, level, showDates, onApply, onClose }: {
  manifest: Manifest; scope: Set<string>; level: RankingLevel; showDates: boolean; onClose: () => void;
  onApply: (ids: Set<string>, level: RankingLevel, showDates: boolean, signal: AbortSignal) => Promise<void>;
}) {
  const { locale, t } = useLanguage();
  const [selected, setSelected] = useState(scope);
  const [selectedLevel, setSelectedLevel] = useState(level);
  const [selectedDates, setSelectedDates] = useState(showDates);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);
  const allSelected = selected.size === manifest.categories.length;
  const hasOptional = manifest.categories.some(category => category.children > 0 && selected.has(category.id));

  function toggle(id: string) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function apply() {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFailed(false);
    try {
      await onApply(selected, selectedLevel, selectedDates, controller.signal);
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true);
        setBusy(false);
      }
    }
  }

  return <Dialog heading={t.scope} onClose={onClose}>
    <fieldset disabled={busy} className="scope-set">
      <legend>{t.categories}</legend>
      <div className="scope-presets">
        <button type="button" className="button" onClick={() => setSelected(new Set(manifest.defaultCategories))}>{t.defaultTypes}</button>
        <button type="button" className="button" aria-pressed={allSelected}
          onClick={() => setSelected(new Set(manifest.categories.map(category => category.id)))}>{t.allTypes}</button>
      </div>
      <div className="scope-options">{manifest.categories.map(category => <label className="scope-option" key={category.id}>
        <input type="checkbox" checked={selected.has(category.id)} onChange={() => toggle(category.id)}/>
        <span>{category.title[locale]}</span>
        <span className="scope-count">{category.children > 0 && selectedLevel === 'individual' ? category.children : category.collections}</span>
      </label>)}</div>
    </fieldset>
    <fieldset className="scope-level" disabled={busy || !hasOptional}>
      <legend>{t.detail}</legend>
      <label><input type="radio" name="detail" checked={selectedLevel === 'collection'}
        onChange={() => setSelectedLevel('collection')}/> {t.collections}</label>
      <label><input type="radio" name="detail" checked={selectedLevel === 'individual'}
        onChange={() => setSelectedLevel('individual')}/> {t.individuals}</label>
    </fieldset>
    <label className="scope-dates">
      <input type="checkbox" checked={selectedDates} disabled={busy} onChange={event => setSelectedDates(event.target.checked)}/>
      {t.showDates}
    </label>
    {failed && <p role="alert" className="error">{t.scopeError}</p>}
    <div className="dialog-actions">
      <button type="button" className="button" onClick={onClose}>{t.cancel}</button>
      <button type="button" className="button primary" disabled={busy || !selected.size} onClick={() => void apply()}>
        {busy ? t.loadingStories : t.apply}
      </button>
    </div>
  </Dialog>;
}

export function tierStyle(tier: Tier): CSSProperties {
  return { '--tier-fill': tier.color, '--tier-ink': tierInk(tier.color) } as CSSProperties;
}
