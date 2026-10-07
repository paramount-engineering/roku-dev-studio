import * as fs from 'fs';
import * as path from 'path';

export const FRAME_CAP = 3000;
// CDP emits a frame per compositor update (~77 fps during animations); keep ≤4 fps so a full run fits the cap.
export const MIN_FRAME_GAP_MS = 250;

/** One check's window on the same epoch-ms clock as the frames, so the player can label frames by check. */
export interface CheckSpan {
  id: string;
  status: string;
  start: number;
  end: number;
}

export interface ScreencastRecorder {
  onFrame(jpeg: Buffer, timestampMs: number): void;
  /** Writes frames.json (the root reports/index.html viewer plays it); `framesJson` is null when no frame arrived. `capped` = frames were dropped past FRAME_CAP. */
  finish(checks?: CheckSpan[]): { frames: number; framesJson: string | null; capped: boolean };
}

export function createScreencastRecorder(dir: string): ScreencastRecorder {
  fs.mkdirSync(dir, { recursive: true });
  const frames: { file: string; t: number }[] = [];
  let capped = false;
  return {
    onFrame(jpeg, t) {
      const last = frames.at(-1);
      if (last && t - last.t < MIN_FRAME_GAP_MS) return;
      if (frames.length >= FRAME_CAP) {
        capped = true;
        return;
      }
      const file = `frame-${String(frames.length + 1).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(dir, file), jpeg);
      frames.push({ file, t });
    },
    finish(checks = []) {
      if (frames.length === 0) {
        fs.rmSync(dir, { recursive: true, force: true });
        return { frames: 0, framesJson: null, capped };
      }
      const framesJson = path.join(dir, 'frames.json');
      fs.writeFileSync(framesJson, JSON.stringify({ tUnit: 'epochMs', frames, checks }));
      return { frames: frames.length, framesJson, capped };
    },
  };
}

