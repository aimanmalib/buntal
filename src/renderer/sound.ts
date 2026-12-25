// Sound (PRD 4.6): a soft evening pad, the current's hush while the player breathes out, and short cues for what
// happens in play. All of it is synthesised here with WebAudio (no audio files, nothing licensed), every value comes
// from config (sound), and each meaningful sound shows a caption so it is never the only signal.
import type { GameConfig } from '../core/config';

export type SoundConfig = GameConfig['sound'];
export type Cue = keyof SoundConfig['cues'];

export interface Note {
  atS: number;
  hz: number;
  decayS: number;
  gain: number;
  wave: OscillatorType;
}

/** The notes a cue plays, relative to now. Pure, so the schedule is tested without an audio device. */
export function cueNotes(cue: Cue, cfg: SoundConfig): Note[] {
  const c = cfg.cues[cue];
  return c.notesHz.map((hz, i) => ({ atS: i * c.stepS, hz, decayS: c.decayS, gain: c.gain, wave: c.wave as OscillatorType }));
}

/** Rising bubble blips after a hiccup: how many, and when each starts. */
export function bubbleStarts(count: number, cfg: SoundConfig): number[] {
  return Array.from({ length: count }, (_, i) => 0.12 + i * cfg.bubble.gapS);
}

export class Sound {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private padGain: GainNode | null = null;
  private padNodes: AudioScheduledSourceNode[] = [];
  private flowGain: GainNode | null = null;
  private flowSrc: AudioBufferSourceNode | null = null;
  private flowing = false;
  private on: boolean;

  constructor(
    private readonly cfg: SoundConfig,
    private readonly caption: (key: string) => void,
  ) {
    this.on = cfg.enabledDefault;
  }

  get enabled(): boolean {
    return this.on;
  }

  setEnabled(on: boolean): void {
    this.on = on;
    if (!on) {
      this.pad(false);
      this.flow(0);
    }
  }

  /** Starts or resumes audio from inside a tap; phone browsers allow it only there. */
  unlock(): void {
    if (!this.enabled) return;
    const ac = this.audio();
    if (ac && ac.state !== 'running') void ac.resume().catch(() => undefined);
  }

  /** The AudioContext is made on first use; a machine without an audio device simply stays silent. */
  private audio(): AudioContext | null {
    if (this.ac) return this.ac;
    try {
      this.ac = new AudioContext();
      this.master = this.ac.createGain();
      this.master.gain.value = this.cfg.masterGain;
      this.master.connect(this.ac.destination);
    } catch {
      this.ac = null;
    }
    return this.ac;
  }

  private tone(n: Note, t0: number): void {
    const ac = this.ac as AudioContext;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = n.wave;
    osc.frequency.value = n.hz;
    const t = t0 + n.atS;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(n.gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.decayS);
    osc.connect(g).connect(this.master as GainNode);
    osc.start(t);
    osc.stop(t + n.decayS + 0.05);
  }

  private bubble(atS: number): void {
    const ac = this.ac as AudioContext;
    const b = this.cfg.bubble;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    const t = ac.currentTime + atS;
    osc.frequency.setValueAtTime(b.fromHz, t);
    osc.frequency.exponentialRampToValueAtTime(b.toHz, t + b.durS);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(b.gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + b.durS);
    osc.connect(g).connect(this.master as GainNode);
    osc.start(t);
    osc.stop(t + b.durS + 0.02);
  }

  /** Plays a cue and shows its caption. */
  cue(cue: Cue): void {
    if (!this.on) return;
    this.caption(`sound.${cue}`);
    const ac = this.audio();
    if (!ac) return;
    for (const n of cueNotes(cue, this.cfg)) this.tone(n, ac.currentTime);
    const c = this.cfg.cues[cue] as { bubbles?: number };
    if (c.bubbles) for (const at of bubbleStarts(c.bubbles, this.cfg)) this.bubble(at);
  }

  /** The evening pad under both levels: detuned pairs through a low-pass filter, faded in and out. */
  pad(on: boolean): void {
    const p = this.cfg.pad;
    if (on && (!this.on || this.padGain)) return;
    if (!on) {
      if (!this.padGain || !this.ac) return;
      const end = this.ac.currentTime + p.fadeS;
      this.padGain.gain.setTargetAtTime(0.0001, this.ac.currentTime, p.fadeS / 4);
      for (const n of this.padNodes) n.stop(end);
      this.padNodes = [];
      this.padGain = null;
      return;
    }
    const ac = this.audio();
    if (!ac) return;
    this.caption('sound.pad');
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = p.filterHz;
    this.padGain = ac.createGain();
    this.padGain.gain.value = 0.0001;
    this.padGain.gain.setTargetAtTime(p.gain, ac.currentTime, p.fadeS / 4);
    filter.connect(this.padGain).connect(this.master as GainNode);
    for (const hz of p.notesHz) {
      for (const cents of [-p.detuneCents, p.detuneCents]) {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = hz;
        osc.detune.value = cents;
        osc.connect(filter);
        osc.start();
        this.padNodes.push(osc);
      }
    }
  }

  /** The current's hush in Level 2: filtered noise whose level follows the current (0..1). */
  flow(current: number): void {
    const fl = this.cfg.flow;
    const want = this.on && current > fl.minCurrent;
    if (want && !this.flowing) this.caption('sound.flow');
    this.flowing = want;
    if (!want && !this.flowGain) return;
    const ac = this.audio();
    if (!ac) return;
    if (!this.flowGain) {
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.flowSrc = ac.createBufferSource();
      this.flowSrc.buffer = buf;
      this.flowSrc.loop = true;
      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = fl.filterHz;
      filter.Q.value = fl.q;
      this.flowGain = ac.createGain();
      this.flowGain.gain.value = 0;
      this.flowSrc.connect(filter).connect(this.flowGain).connect(this.master as GainNode);
      this.flowSrc.start();
    }
    this.flowGain.gain.setTargetAtTime(want ? fl.gain * Math.min(1, current) : 0, ac.currentTime, 0.12);
    if (!this.on) {
      this.flowSrc?.stop();
      this.flowSrc = null;
      this.flowGain = null;
    }
  }

  /** Leaving a level: the pad fades and the current falls silent. */
  quiet(): void {
    this.pad(false);
    if (this.flowGain && this.ac) this.flowGain.gain.setTargetAtTime(0, this.ac.currentTime, 0.2);
    this.flowing = false;
  }
}
