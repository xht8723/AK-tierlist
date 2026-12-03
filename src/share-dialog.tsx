import { useEffect, useMemo, useState } from 'react';
import { Dialog } from './components';
import { useLanguage } from './language';
import type { Category, Story } from './model';
import { cardSpanWidth, measureCaption, shareLayout } from './share-layout';
import type { ShareCaption, ShareLayout, ShareTier } from './share-layout';

type Preview = { board: ShareLayout; attempt: number; url: string | null };

export function ShareDialog({ tiers, stories, categories, showDates, newStoryIds, onClose }: {
  tiers: ShareTier[]; stories: ReadonlyMap<string, Story>; categories: ReadonlyMap<string, Category>;
  showDates: boolean; newStoryIds: ReadonlySet<string>; onClose: () => void;
}) {
  const { locale, t } = useLanguage();
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<Preview>();
  const plan = useMemo(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return null;
    const captions = new Map<string, ShareCaption>();
    for (const { stories: ranked } of tiers) {
      for (const story of ranked) {
        const parent = story.parentId ? stories.get(story.parentId) : undefined;
        const width = cardSpanWidth(newStoryIds.has(story.id) ? 2 : 1);
        captions.set(story.id, measureCaption(ctx, story, parent, locale, showDates, width));
      }
    }
    return { captions, board: shareLayout(tiers, showDates, story => captions.get(story.id)!.height, newStoryIds) };
  }, [tiers, stories, locale, showDates, newStoryIds]);
  const board = plan?.board;
  const captions = plan?.captions;
  const result = preview && preview.board === board && preview.attempt === attempt ? preview : undefined;
  const failed = !plan || Boolean(result && !result.url);

  useEffect(() => {
    if (!board || !captions) return;
    const controller = new AbortController();
    let url: string | undefined;
    import('./render-jpg').then(async ({ renderJpg }) => {
      if (controller.signal.aborted) return;
      const blob = await renderJpg({ board, language: locale, captions, categories },
        controller.signal);
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setPreview({ board, attempt, url });
    }).catch(() => {
      if (!controller.signal.aborted) setPreview({ board, attempt, url: null });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [board, locale, captions, categories, attempt]);

  return <Dialog heading={t.exportJpg} onClose={onClose} className="share-dialog">
    <div className="jpg-preview" aria-busy={!result && !failed}>
      {result?.url ? <img key={result.url} src={result.url} alt={t.site}/> :
        failed ? <div className="jpg-preview-message">
          <p className="error" role="alert">{t.jpgFailed}</p>
          {plan && <button type="button" className="button" onClick={() => setAttempt(value => value + 1)}>{t.retry}</button>}
        </div> : null}
    </div>
    <div className="dialog-actions">
      {result?.url ? <a className="button primary" href={result.url}
        download="arknights-tier-list.jpg">{t.jpgDownload}</a> :
        <button type="button" className="button primary" disabled>{t.jpgDownload}</button>}
    </div>
  </Dialog>;
}
