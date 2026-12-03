import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BoardFileError, decodeBoard, encodeBoard, maxBoardBytes } from './board-file';
import type { SavedBoard } from './board-file';
import type { SaveStatus } from './use-board';
import { Dialog } from './components';
import { useLanguage } from './language';

export function BoardFiles({ board, status, onImport, announce, shareAction }: {
  board: SavedBoard;
  status: SaveStatus;
  onImport: (board: SavedBoard) => void;
  announce: (message: string) => void;
  shareAction: ReactNode;
}) {
  const { t } = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const fileSequence = useRef(0);
  const [error, setError] = useState<'importInvalid' | 'importVersion' | 'importRead'>();
  const [candidate, setCandidate] = useState<{ board: SavedBoard; file: string }>();

  async function readBoard(file: File) {
    const sequence = ++fileSequence.current;
    setError(undefined);
    try {
      if (file.size > maxBoardBytes) throw new BoardFileError('invalid');
      const decoded = decodeBoard(await file.text());
      if (sequence === fileSequence.current) setCandidate({ board: decoded, file: file.name });
    } catch (failure) {
      if (sequence !== fileSequence.current) return;
      setError(failure instanceof BoardFileError ?
        (failure.kind === 'version' ? 'importVersion' : 'importInvalid') : 'importRead');
    }
  }

  function downloadBoard() {
    const url = URL.createObjectURL(new Blob([encodeBoard(board)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'arknights-tier-list.json';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce(t.exported);
  }

  return <div className="board-files">
    <div className="file-actions">
      {shareAction}
      <button type="button" className="button" onClick={downloadBoard}>{t.exportBoard}</button>
      <button type="button" className="button" onClick={() => input.current?.click()}>{t.importBoard}</button>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void readBoard(file);
      }}/>
    </div>
    {status !== 'ready' && status !== 'saved' &&
      <p className="save-warning" role="alert">{t[status]}</p>}
    {error && <p role="alert" className="error">{t[error]}</p>}
    {candidate && <Dialog heading={t.importConfirm} onClose={() => setCandidate(undefined)}>
      <p className="file-summary">{t.importSummary(candidate.file, candidate.board.tiers.length,
        candidate.board.tiers.reduce((total, tier) => total + tier.stories.length, 0))}</p>
      <p className="muted">{t.importHint}</p>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={() => setCandidate(undefined)}>{t.cancel}</button>
        <button type="button" className="button primary" onClick={() => {
          onImport(candidate.board);
          setCandidate(undefined);
          announce(t.imported);
        }}>{t.importReplace}</button>
      </div>
    </Dialog>}
  </div>;
}
