import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Drop } from './model';

type DragItem = { kind: 'story' | 'tier'; id: string };
type DragView = DragItem & { target?: Drop; source?: { tierId: string; height: number } };

function dragOverlay(original: HTMLElement, startX: number, startY: number) {
  const box = original.getBoundingClientRect();
  const offsetX = startX - box.left;
  const offsetY = startY - box.top;
  const layer = document.createElement('div');
  layer.className = 'drag-overlay';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');

  const copy = original.cloneNode(true) as HTMLElement;
  // Keep the replica out of board queries and preserve the thumbnail currently on screen.
  for (const name of ['data-story', 'data-tier-handle', 'data-drop-zone']) copy.removeAttribute(name);
  for (const image of copy.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) image.loading = 'eager';
  copy.style.width = `${box.width}px`;
  copy.style.height = `${box.height}px`;
  layer.append(copy);
  document.body.append(layer);

  return {
    move(x: number, y: number) {
      copy.style.translate = `${x - offsetX}px ${y - offsetY}px`;
    },
    remove() { layer.remove(); },
  };
}

function dropAt(x: number, y: number, item: DragItem, previous?: Drop): Drop | undefined {
  const element = document.elementFromPoint(x, y);
  if (item.kind === 'tier') {
    const row = element?.closest<HTMLElement>('[data-tier-row]');
    if (!row) return element?.closest('.tiers') ? previous : undefined;
    const tierId = row.dataset.tierRow!;
    if (tierId === item.id) return previous;
    const box = row.getBoundingClientRect();
    return { tierId, after: y >= box.top + box.height / 2 };
  }

  const area = element?.closest<HTMLElement>('[data-drop-zone]');
  if (!area?.dataset.dropZone) return;
  const tierId = area.dataset.dropZone;
  if (tierId === 'pool') return { tierId };
  const anchor = element?.closest<HTMLElement>('[data-story]');
  if (!anchor?.dataset.story) {
    // Crossing a gutter inside the grid should keep the current insertion point.
    if (previous?.tierId === tierId && element?.closest('.tier-cards')) return previous;
    return { tierId };
  }
  if (anchor.dataset.story === item.id) return previous?.tierId === tierId ? previous : undefined;
  const box = anchor.getBoundingClientRect();
  const fullWidth = box.width >= anchor.parentElement!.getBoundingClientRect().width - 1;
  const after = fullWidth ? y >= box.top + box.height / 2 : x >= box.left + box.width / 2;
  return { tierId, anchor: anchor.dataset.story, after };
}

function scrollNearEdge(x: number, y: number, scrollPool: boolean) {
  const speed = (distance: number) => distance < 0 || distance > 58 ? 0 : Math.ceil((58 - distance) / 3);
  const pool = scrollPool && document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-pool-scroll]');
  if (pool) {
    const bounds = pool.getBoundingClientRect();
    const delta = speed(bounds.bottom - y) - speed(y - bounds.top);
    const previous = pool.scrollTop;
    pool.scrollTop += delta;
    if (pool.scrollTop !== previous) return true;
  }
  const delta = speed(window.innerHeight - y) - speed(y);
  const previous = window.scrollY;
  if (delta) window.scrollBy(0, delta);
  return window.scrollY !== previous;
}

export function useBoardDrag(onDrop: (item: DragItem, target: Drop) => void) {
  const [drag, setDrag] = useState<DragView>();
  const detach = useRef<() => void>(null);
  const suppress = useRef<number>(0);
  const dropHandler = useRef(onDrop);

  useEffect(() => () => detach.current?.(), []);
  useLayoutEffect(() => { dropHandler.current = onDrop; }, [onDrop]);

  function start(event: ReactPointerEvent<HTMLElement>, item: DragItem, original: HTMLElement) {
    if (event.button !== 0 || !event.isPrimary || detach.current) return;
    if (item.kind === 'story' && event.pointerType === 'touch' &&
      !(event.target as Element).closest('[data-touch-drag]')) return;

    // Capture on the workspace so replacing a card in another grid does not end the drag.
    const { currentTarget: surface, pointerId, clientX: startX, clientY: startY } = event;
    let x = startX;
    let y = startY;
    let sampledX = startX;
    let sampledY = startY;
    let needsSample = true;
    let target: Drop | undefined;
    let shownTarget: Drop | undefined | null = null;
    let source: DragView['source'];
    let overlay: ReturnType<typeof dragOverlay> | undefined;
    let active = false;
    let frame = 0;
    const sourceRow = item.kind === 'story' ? (event.target as Element).closest<HTMLElement>('[data-tier-row]') : null;

    function sample() {
      const next = dropAt(x, y, item, target);
      if (next?.tierId !== target?.tierId || next?.anchor !== target?.anchor || next?.after !== target?.after) {
        target = next;
      }
      sampledX = x;
      sampledY = y;
      needsSample = false;
    }

    function refresh() {
      const scrolled = scrollNearEdge(x, y, item.kind === 'story');
      // A reflow alone must not turn the new card under a stationary pointer into another target.
      if (scrolled || needsSample || x !== sampledX || y !== sampledY) {
        sample();
        overlay?.move(x, y);
        if (target !== shownTarget) {
          shownTarget = target;
          setDrag({ ...item, target, source });
        }
      }
      frame = requestAnimationFrame(refresh);
    }

    function move(pointer: PointerEvent) {
      if (pointer.pointerId !== pointerId) return;
      x = pointer.clientX;
      y = pointer.clientY;
      if (!active && Math.hypot(x - startX, y - startY) >= 7) {
        if (!original.isConnected) {
          stop();
          return;
        }
        active = true;
        if (sourceRow?.dataset.tierRow) {
          // Keep the rows below the source from shifting underneath the pointer.
          source = { tierId: sourceRow.dataset.tierRow, height: sourceRow.getBoundingClientRect().height };
        }
        surface.setPointerCapture(pointerId);
        surface.addEventListener('lostpointercapture', cancel);
        overlay = dragOverlay(original, startX, startY);
        refresh();
      }
      if (active) pointer.preventDefault();
    }

    function stop() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('blur', stop);
      surface.removeEventListener('lostpointercapture', cancel);
      cancelAnimationFrame(frame);
      overlay?.remove();
      if (surface.hasPointerCapture(pointerId)) surface.releasePointerCapture(pointerId);
      if (active) {
        setDrag(undefined);
        suppress.current = performance.now() + 120;
      }
      detach.current = null;
    }

    function release(pointer: PointerEvent) {
      if (pointer.pointerId !== pointerId) return;
      x = pointer.clientX;
      y = pointer.clientY;
      if (active && (needsSample || x !== sampledX || y !== sampledY)) sample();
      stop();
      if (active && target) dropHandler.current(item, target);
    }

    function cancel(pointer: PointerEvent) {
      if (pointer.pointerId === pointerId) stop();
    }

    function key(keyboard: KeyboardEvent) {
      if (keyboard.key === 'Escape') stop();
    }

    function scrolled() {
      needsSample = true;
    }

    detach.current = stop;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('blur', stop);
  }

  return { drag, start, clickAfterDrag: () => performance.now() < suppress.current };
}
