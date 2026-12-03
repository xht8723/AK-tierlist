import { useLayoutEffect, useRef, useState } from 'react';
import { boardKey, decodeBoard, encodeBoard, newBoard } from './board-file';
import type { SavedBoard } from './board-file';

export type SaveStatus = 'ready' | 'saved' | 'invalidStored' | 'unsaved' | 'conflict';

function restore(defaults: string[]): { board: SavedBoard; raw: string | null; status: SaveStatus } {
  let raw: string | null;
  try {
    raw = localStorage.getItem(boardKey);
  } catch {
    return { board: newBoard(defaults), raw: null, status: 'unsaved' };
  }
  try {
    return { board: raw === null ? newBoard(defaults) : decodeBoard(raw), raw, status: raw === null ? 'ready' : 'saved' };
  } catch {
    return { board: newBoard(defaults), raw, status: 'invalidStored' };
  }
}

export function useBoard(defaults: string[]) {
  const [initial] = useState(() => restore(defaults));
  const [board, setBoard] = useState(initial.board);
  const [status, setStatus] = useState(initial.status);
  const previousBoard = useRef(initial.board);
  const previousRaw = useRef(initial.raw);

  useLayoutEffect(() => {
    if (previousBoard.current === board) return;
    previousBoard.current = board;
    try {
      if (localStorage.getItem(boardKey) !== previousRaw.current) {
        setStatus('conflict');
        return;
      }
      const raw = encodeBoard(board);
      localStorage.setItem(boardKey, raw);
      previousRaw.current = raw;
      setStatus('saved');
    } catch {
      setStatus('unsaved');
    }
  }, [board]);
  return { board, setBoard, status };
}
