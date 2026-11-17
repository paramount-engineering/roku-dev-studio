/**
 * Floating "Jump to Latest Logs" button for any streaming scroller — the affordance the Console panel
 * hand-rolls (`.telnet-scroll-to-bottom`; its CSS ships in every window's stylesheet). Hidden while the view
 * follows the tail, shown once the user wheels up, click re-pins and jumps. Hosts call `notifyAppended()`
 * after adding content instead of forcing `scrollTop` themselves, so a reader who scrolled up is left alone.
 *
 * Wheel-up is the only "leave the tail" gesture (same rule as the Console panel): inferring it from
 * distance-to-bottom misfires during layout churn, and a reader at the tail wants to stay there.
 */
import { S } from '@shared/strings/index.js';
import { icon } from './dom.js';

const TAIL_THRESHOLD_PX = 24;

export interface ScrollToBottomHandle {
  /** True while appended content should keep the view at the tail. */
  pinned(): boolean;
  /** Leave the tail without a user gesture (a find navigation, for example). */
  unpin(): void;
  /** Content was appended: follow the tail when pinned, otherwise surface the button. */
  notifyAppended(): void;
  dispose(): void;
}

export function attachScrollToBottom(
  scroller: HTMLElement,
  opts: { container?: HTMLElement; scrollToEnd?: () => void } = {}
): ScrollToBottomHandle {
  const container = opts.container ?? scroller.parentElement ?? scroller;
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const scrollToEnd = opts.scrollToEnd ?? ((): void => { scroller.scrollTop = scroller.scrollHeight; });
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'telnet-scroll-to-bottom';
  btn.hidden = true;
  btn.title = S.app.jumpToLatestLogs;
  btn.setAttribute('aria-label', S.app.jumpToLatestLogs);
  btn.innerHTML = icon('chevron-down', 'icon-sm');
  container.appendChild(btn);

  let pinned = true;
  const nothingToScroll = (): boolean => scroller.scrollHeight <= scroller.clientHeight + 1;
  const nearBottom = (): boolean => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= TAIL_THRESHOLD_PX;
  const update = (): void => { btn.hidden = pinned || nothingToScroll(); };
  const onWheel = (e: WheelEvent): void => {
    if (e.deltaY < 0 && !nothingToScroll()) { pinned = false; update(); }
  };
  const onScroll = (): void => {
    if (!pinned && nearBottom()) pinned = true; // scrolled back down by hand: follow again
    update();
  };
  const onClick = (): void => { pinned = true; scrollToEnd(); update(); };
  scroller.addEventListener('wheel', onWheel, { passive: true });
  scroller.addEventListener('scroll', onScroll, { passive: true });
  btn.addEventListener('click', onClick);
  return {
    pinned: () => pinned,
    unpin: () => { pinned = false; update(); },
    notifyAppended: () => { if (pinned) scrollToEnd(); update(); },
    dispose: () => {
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('scroll', onScroll);
      btn.removeEventListener('click', onClick);
      btn.remove();
    }
  };
}

const lazy = new WeakMap<HTMLElement, ScrollToBottomHandle>();
/** One handle per plain (non-virtualized) scroller, attached on first use — for hosts that just append DOM and
 *  used to force `scrollTop = scrollHeight`. */
export function scrollToBottomFor(scroller: HTMLElement): ScrollToBottomHandle {
  let h = lazy.get(scroller);
  if (!h) { h = attachScrollToBottom(scroller); lazy.set(scroller, h); }
  return h;
}
