// What every screen can reach: language, the chosen input, navigation and the play session.
import type { GameConfig, InputMode } from '../../core/config';
import type { Lang } from '../../core/i18n';
import type { Prefs } from '../../core/prefs';
import type { PlaySession, SessionUpdate } from '../session';
import type { Estuary } from '../estuary';
import type { Sound } from '../sound';
import type { BuntalBridge } from '../source';

export type ScreenId = 'welcome' | 'consent' | 'ready' | 'calib' | 'l1' | 'l2' | 'settings';

export interface Screen {
  id: ScreenId;
  el: HTMLElement;
  /** Called on show; returns the element that takes focus. */
  enter(arg?: string): HTMLElement | null | Promise<HTMLElement | null>;
  leave?(): void;
  update?(u: SessionUpdate): void;
  /** Keys the screen handles itself (after Esc and the simulator keys). */
  key?(e: KeyboardEvent): void;
  /** Re-renders text that depends on language and is not data-i18n (rare). */
  relabel?(): void;
}

export interface AppContext {
  cfg: GameConfig;
  /** The estuary layers: drift speed or a distance to follow. */
  world: Estuary;
  /** Synthesised sound with captions. */
  sound: Sound;
  bridge: BuntalBridge;
  lang(): Lang;
  /** The input the next session will use (env choice, or sim from "Try without a camera"). */
  mode(): InputMode;
  setMode(m: InputMode): void;
  go(id: ScreenId, arg?: string): void;
  session(): PlaySession | null;
  /** Starts a session in mode(); resolves to an error key for the notice, or null when running. */
  startSession(): Promise<string | null>;
  /** Stops the session (camera off) and returns to the welcome screen with a notice. */
  stopSession(noticeKey?: string): Promise<void>;
  /** True once any session ran in this app run, so there is something to export. */
  hasLog(): boolean;
  /** Writes buntal-log-<date>.zip to Downloads and shows the outcome in the notice. */
  exportLog(): Promise<void>;
  notice(key: string, vars?: Record<string, string | number>): void;
  /** The input ended on its own during a level (error, or the recording ran out): the session log keeps where and why. */
  interrupted(screen: ScreenId, cause: string): void;
  /** Saved player settings (S7). setPrefs saves and applies at once (language, motion, contrast, sound, captions). */
  prefs(): Prefs;
  setPrefs(patch: Partial<Prefs>): void;
  /** Delete everything (S7): settings back to defaults and the saved API key removed. */
  deleteEverything(): Promise<void>;
}
