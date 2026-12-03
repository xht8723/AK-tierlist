import { useState } from 'react';
import { Dialog, tierStyle } from './components';
import { useLanguage } from './language';
import { detailedDate, periodSource, storyPeriods, tierColors, tierName, title } from './model';
import type { Drop, Manifest, Story, Tier } from './model';

export function StoryActions({ story, parent, manifest, tiers, visibleIds, showDates, markedNew, toggleNew, close, move }: {
  story: Story; parent?: Story; manifest: Manifest; tiers: Tier[]; visibleIds: ReadonlySet<string>;
  showDates: boolean; markedNew: boolean; toggleNew: () => void;
  close: () => void; move: (story: Story, drop: Drop, closeDialog?: boolean) => void;
}) {
  const { locale, t } = useLanguage();
  const position = tiers.find(tier => tier.stories.includes(story.id));
  const neighbors = position?.stories.filter(id => visibleIds.has(id)) ?? [];
  const index = neighbors.indexOf(story.id);
  const { inherited, periods } = storyPeriods(story, parent);
  const periodHeading = inherited ? t.collectionDates : t.releaseDates;

  return <Dialog heading={title(story, locale)} onClose={close}>
    {locale === 'en' && story.title.en && <p className="original-title" lang="zh-Hans">{story.title.zh}</p>}
    {parent && <p className="muted">{t.collection} · {title(parent, locale)}</p>}
    {showDates && <section className="story-periods" aria-label={periodHeading}>
      <h3>{periodHeading}</h3>
      {periods.length ? periods.map((period, i) => <div className="period" key={i}>
        <div><strong>{t.period[period.kind]}</strong><span>{detailedDate(period, locale)}</span></div>
        <a href={periodSource(period, manifest)} title={period.source} target="_blank" rel="noreferrer">{t.source}</a>
      </div>) : <p>{t.pending}</p>}
    </section>}
    <h3>{t.moveToTier}</h3>
    <div className="target-tiers">
      {tiers.map(tier => <button type="button" className="button target-tier" key={tier.id}
        style={tierStyle(tier)} disabled={position?.id === tier.id} onClick={() => move(story, { tierId: tier.id }, true)}>
        <i/>{tierName(tier, locale)}{position?.id === tier.id && t.current}
      </button>)}
      {position && <button type="button" className="button" onClick={() => move(story, { tierId: 'pool' }, true)}>{t.unranked}</button>}
      {!tiers.length && <p className="muted">{t.moveEmpty}</p>}
    </div>
    {position && neighbors.length > 1 && <div className="story-action-group">
      <button type="button" className="button" disabled={index <= 0}
        onClick={() => move(story, { tierId: position.id, anchor: neighbors[index - 1] })}>{t.earlier}</button>
      <button type="button" className="button" disabled={index === neighbors.length - 1}
        onClick={() => move(story, { tierId: position.id, anchor: neighbors[index + 1], after: true })}>{t.later}</button>
    </div>}
    <div className="story-action-group">
      <button type="button" className="button" onClick={toggleNew}>{markedNew ? t.unmarkNew : t.markNew}</button>
    </div>
  </Dialog>;
}

export function TierSettings({ tier, tiers, close, save, reorder, remove }: {
  tier: Tier; tiers: Tier[]; close: () => void; save: (tier: Tier) => void;
  reorder: (direction: -1 | 1) => void; remove: () => void;
}) {
  const { locale, t } = useLanguage();
  const label = tierName(tier, locale);
  const [name, setName] = useState(label);
  const [color, setColor] = useState(tier.color);
  const index = tiers.findIndex(other => other.id === tier.id);

  return <Dialog heading={t.edit(label)} onClose={close}>
    <form onSubmit={event => {
      event.preventDefault();
      if (name.trim()) save(name === label ? { ...tier, color } : { ...tier, name, color, defaultLabel: undefined });
    }}>
      <label className="field">{t.tierName}
        <input type="text" value={name} onChange={event => setName(event.target.value)} required maxLength={48}/>
      </label>
      <fieldset className="color-set">
        <legend>{t.tierColor}</legend>
        <div className="color-options">
          {tierColors.map((swatch, i) => <button type="button" className="swatch" key={swatch}
            style={{ background: swatch }} aria-label={t.preset(i + 1)} aria-pressed={color === swatch}
            onClick={() => setColor(swatch)}/>)}
          <input type="color" aria-label={t.customColor} value={color} onChange={event => setColor(event.target.value)}/>
        </div>
      </fieldset>
      <div className="tier-order">
        <button type="button" className="button" disabled={index === 0} onClick={() => reorder(-1)}>{t.moveUp}</button>
        <button type="button" className="button" disabled={index === tiers.length - 1} onClick={() => reorder(1)}>{t.moveDown}</button>
      </div>
      <div className="dialog-actions">
        <button type="button" className="button danger" onClick={remove} title={t.deleteHint}>{t.deleteTier}</button>
        <button type="submit" className="button primary" disabled={!name.trim()}>{t.saveTier}</button>
      </div>
    </form>
  </Dialog>;
}
