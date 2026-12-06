// ============================================================================
// 《秘术弹珠法师》程序化工作室音效与触感引擎 (Zero-Asset WebAudio Synth + Haptics)
// 严格执行：C大调双八度五声音阶连击、+0.5半音金币拉链、双音阶立体按钮、逐星盖章和弦
// ============================================================================

import type { BoardPropKind, ElementalReactionKind } from '../core/contracts';

const PENTATONIC_2OCT: readonly number[] = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

const LOBBY_ARP_SEMITONES: readonly number[] = [0, 4, 7, 11, 14, 11, 7, 4, 2, 7, 9, 14, 16, 14, 9, 7];
const BATTLE_ARP_SEMITONES: readonly number[] = [0, 3, 7, 10, 12, 10, 7, 3, -2, 2, 5, 10, 7, 5, 3, 2];

export interface SoundConfig {
  muted: boolean;
  haptics: boolean;
}

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export class SoundDirector {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private haptics = true;
  private backgroundSuspended = false;
  private lifecycleBound = false;

  private desiredBgmMode: 'lobby' | 'battle' | null = null;
  private activeBgmMode: 'lobby' | 'battle' | null = null;
  private bgmTimerId: number | null = null;
  private bgmStep = 0;

  // 并发限流与拉链状态
  private lastHitComboAtMs = 0;
  private lastBallCastAtMs = 0;
  private lastLaserAtMs = 0;
  private lastExplosionAtMs = 0;
  private lastFreezeAtMs = 0;
  private lastPropTriggerAtMs = 0;
  private lastPetCastAtMs = 0;
  private lastReactionAtMs = 0;
  private lastCoinZipperAtMs = 0;
  private coinZipperSemitone = 0;

  public constructor() {
    this.bindAppLifecycleListeners();
  }

  public setAppForegroundState(inForeground: boolean): void {
    this.backgroundSuspended = !inForeground;
    if (!inForeground) {
      this.clearBgmTimer();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
      return;
    }

    if (!this.muted) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (this.desiredBgmMode && !this.bgmTimerId) {
        this.startBgmLoop(this.desiredBgmMode);
      }
    }
  }

  private bindAppLifecycleListeners(): void {
    if (this.lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.lifecycleBound = true;

    const syncVisibility = () => {
      const hidden = document.visibilityState === 'hidden' || document.hidden;
      this.setAppForegroundState(!hidden);
    };

    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('pagehide', () => this.setAppForegroundState(false));
    window.addEventListener('blur', () => this.setAppForegroundState(false));
    window.addEventListener('focus', () => {
      if (!document.hidden) {
        this.setAppForegroundState(true);
      }
    });
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // 忽略受限环境下的自动播放阻断异常
      });
    }

    // 播放 1 采样静音缓冲以彻底唤醒移动端 WebView 硬件声道
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // 忽略异常
    }

    if (this.desiredBgmMode && !this.bgmTimerId && !this.muted) {
      this.startBgmLoop(this.desiredBgmMode);
    }
  }

  public setConfig(config: SoundConfig): void {
    this.muted = config.muted;
    this.haptics = config.haptics;

    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.82, now, 0.02);
    }

    if (this.muted || this.backgroundSuspended) {
      this.clearBgmTimer();
    } else if (this.desiredBgmMode && !this.bgmTimerId) {
      this.startBgmLoop(this.desiredBgmMode);
    }
  }

  public startBgm(mode: 'lobby' | 'battle'): void {
    this.desiredBgmMode = mode;
    if (this.muted || this.backgroundSuspended) return;
    if (this.activeBgmMode === mode && this.bgmTimerId !== null) return;
    this.startBgmLoop(mode);
  }

  public stopBgm(): void {
    this.desiredBgmMode = null;
    this.clearBgmTimer();
    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
  }

  /**
   * 立体弹簧按钮按下：380Hz -> 190Hz 28ms 清脆物理下陷 "Thok" + 8ms 微振
   */
  public playButtonDown(): void {
    this.vibrate(8);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.028);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  /**
   * 立体弹簧按钮弹起：680Hz -> 1040Hz 40ms 明亮果冻回弹 "Pop"
   */
  public playButtonUp(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.04);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  /**
   * 法师挥杖连珠发射清脆奥术弹射声
   */
  public playBallCast(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBallCastAtMs < 24) return;
    this.lastBallCastAtMs = nowMs;

    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(790, now + 0.055);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.068);
  }

  /**
   * 2-Octave C大调五声音阶连击音效：
   * [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24] 半音 (523.25 * 2^(s/12))
   * combo >= 5 时自动叠加 -12st 低八度重鼓与 +12st 高八度风铃泛音
   */
  public playHitCombo(combo: number, isHeavy: boolean, isBlocked: boolean): void {
    const nowMs = performance.now();
    const minGap = isHeavy ? 12 : 22;
    if (nowMs - this.lastHitComboAtMs < minGap) return;
    this.lastHitComboAtMs = nowMs;

    if (isHeavy) {
      this.vibrate(14);
    } else if (isBlocked) {
      this.vibrate(6);
    }

    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    if (isBlocked) {
      // 正面铁盾格挡：沉闷金属铛声
      const clang = ctx.createOscillator();
      const clangGain = ctx.createGain();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(245, now);
      clang.frequency.exponentialRampToValueAtTime(132, now + 0.075);

      clangGain.gain.setValueAtTime(0.001, now);
      clangGain.gain.linearRampToValueAtTime(0.22, now + 0.004);
      clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      const ring = ctx.createOscillator();
      const ringGain = ctx.createGain();
      ring.type = 'square';
      ring.frequency.setValueAtTime(612, now);
      ring.frequency.exponentialRampToValueAtTime(495, now + 0.05);
      ringGain.gain.setValueAtTime(0.06, now);
      ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);

      clang.connect(clangGain);
      clangGain.connect(this.masterGain);
      ring.connect(ringGain);
      ringGain.connect(this.masterGain);

      clang.start(now);
      clang.stop(now + 0.085);
      ring.start(now);
      ring.stop(now + 0.056);
      return;
    }

    const safeCombo = Math.max(1, Math.floor(combo));
    const semitone =
      safeCombo <= PENTATONIC_2OCT.length
        ? (PENTATONIC_2OCT[safeCombo - 1] ?? 0)
        : (PENTATONIC_2OCT[5 + ((safeCombo - 12) % 6)] ?? 12);

    const baseFreq = 523.25 * Math.pow(2, semitone / 12);

    // 主音：清澈木琴/水晶击弦包络
    const mainOsc = ctx.createOscillator();
    const mainGain = ctx.createGain();
    mainOsc.type = isHeavy ? 'triangle' : 'sine';
    mainOsc.frequency.setValueAtTime(baseFreq * (isHeavy ? 1.04 : 1.0), now);
    mainOsc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.025);

    const peakGain = isHeavy ? 0.25 : 0.17;
    const decaySec = isHeavy ? 0.15 : 0.105;
    mainGain.gain.setValueAtTime(0.001, now);
    mainGain.gain.linearRampToValueAtTime(peakGain, now + 0.004);
    mainGain.gain.exponentialRampToValueAtTime(0.001, now + decaySec);

    mainOsc.connect(mainGain);
    mainGain.connect(this.masterGain);
    mainOsc.start(now);
    mainOsc.stop(now + decaySec + 0.01);

    // 暴击瞬态敲击脆响
    if (isHeavy) {
      this.triggerFilteredNoise(now, 0.032, 2400, 'bandpass', 0.14);
    }

    // 满 5 连击叠加 -12st 低音底鼓与 +12st 晶莹风铃泛音
    if (safeCombo >= 5) {
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(baseFreq * 0.5, now);
      subOsc.frequency.exponentialRampToValueAtTime(Math.max(55, baseFreq * 0.28), now + 0.085);

      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.16, now + 0.005);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      subOsc.connect(subGain);
      subGain.connect(this.masterGain);
      subOsc.start(now);
      subOsc.stop(now + 0.095);

      const bellOsc = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bellOsc.type = 'sine';
      bellOsc.frequency.setValueAtTime(baseFreq * 2, now);

      bellGain.gain.setValueAtTime(0.001, now);
      bellGain.gain.linearRampToValueAtTime(0.085, now + 0.003);
      bellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      bellOsc.connect(bellGain);
      bellGain.connect(this.masterGain);
      bellOsc.start(now);
      bellOsc.stop(now + 0.17);
    }
  }

  /**
   * 战利品成串磁吸拉链音效：+0.5 半音微步上扬，28ms 并发节流，400ms 自动归零
   */
  public playCoinZipper(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCoinZipperAtMs < 28) return;
    if (nowMs - this.lastCoinZipperAtMs > 400) {
      this.coinZipperSemitone = 0;
    } else {
      this.coinZipperSemitone = Math.min(20, this.coinZipperSemitone + 0.5);
    }
    this.lastCoinZipperAtMs = nowMs;

    this.vibrate(4);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const freq = 987.77 * Math.pow(2, this.coinZipperSemitone / 12);

    const osc = ctx.createOscillator();
    const shimmer = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.06, now + 0.075);

    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.045, now);
    shimmerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    shimmer.start(now);
    osc.stop(now + 0.09);
    shimmer.stop(now + 0.07);
  }

  /**
   * 贯穿激光魔球高频棱镜扫射音效
   */
  public playLaser(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastLaserAtMs < 45) return;
    this.lastLaserAtMs = nowMs;

    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.14);
    filter.Q.setValueAtTime(3.2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.145);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.155);
  }

  /**
   * 火球 / 抱弹火蝠 / 黑洞轰隆低频冲击爆炸声
   */
  public playExplosion(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastExplosionAtMs < 48) return;
    this.lastExplosionAtMs = nowMs;

    this.vibrate([16, 20, 26]);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 低音胸腔震击
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.26);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.34, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.29);

    // 滤波白噪爆破气流
    this.triggerFilteredNoise(now, 0.25, 920, 'lowpass', 0.26, 75);
  }

  /**
   * 寒冰凝结清脆冰晶碎裂声
   */
  public playFreeze(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastFreezeAtMs < 55) return;
    this.lastFreezeAtMs = nowMs;

    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const notes = [1567.98, 2093.0, 2637.02];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.022;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, start + 0.11);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);

      osc.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      }
      osc.start(start);
      osc.stop(start + 0.13);
    });

    this.triggerFilteredNoise(now, 0.075, 3600, 'highpass', 0.1);
  }

  /**
   * 棋盘互动机关触发音效：
   * clone_gate / prism_bumper: 清脆水晶双音泛音
   * stone_pillar: 厚重花岗岩崩裂脆响
   * powder_keg: 炼金火药桶低频轰鸣爆破
   */
  public playPropTrigger(kind: BoardPropKind): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPropTriggerAtMs < 28) return;
    this.lastPropTriggerAtMs = nowMs;

    if (kind === 'powder_keg') {
      this.playExplosion();
      return;
    }

    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    if (kind === 'clone_gate' || kind === 'prism_bumper') {
      this.vibrate(6);
      const freqs =
        kind === 'clone_gate' ? [1318.51, 1975.53, 2637.02] : [1174.66, 1760.0, 2349.32];

      freqs.forEach((freq, idx) => {
        const start = now + idx * 0.018;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 2 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.04, start + 0.11);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(idx === 2 ? 0.08 : 0.15, start + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);

        osc.connect(gain);
        if (this.masterGain) {
          gain.connect(this.masterGain);
        }
        osc.start(start);
        osc.stop(start + 0.14);
      });
      return;
    }

    // stone_pillar: 沉稳岩石撞击与裂纹脆响
    this.vibrate(10);
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(195, now);
    thud.frequency.exponentialRampToValueAtTime(64, now + 0.095);

    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.24, now + 0.004);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.11);

    this.triggerFilteredNoise(now, 0.065, 1350, 'bandpass', 0.18, 420);
  }

  /**
   * 伴飞元素魔宠自动施法清亮星铃与奥术吐息声
   */
  public playPetCast(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPetCastAtMs < 40) return;
    this.lastPetCastAtMs = nowMs;

    this.vibrate(8);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const notes = [659.25, 987.77, 1318.51];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.024;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, start + 0.12);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.135);

      osc.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      }
      osc.start(start);
      osc.stop(start + 0.145);
    });

    this.triggerFilteredNoise(now + 0.02, 0.08, 2800, 'bandpass', 0.09, 1400);
  }

  /**
   * 大波怪物来袭 / 致死红线锁定号角警报
   */
  public playWarningSiren(): void {
    this.vibrate([24, 36, 32]);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    for (let i = 0; i < 2; i++) {
      const start = now + i * 0.2;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, start);
      osc.frequency.linearRampToValueAtTime(311.13, start + 0.09);
      osc.frequency.linearRampToValueAtTime(207.65, start + 0.18);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1350, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.2, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.185);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.195);
    }
  }

  /**
   * 法师受击沉重闷响与心跳震动
   */
  public playHeroHurt(): void {
    this.vibrate([30, 20, 45]);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.19);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);

    this.triggerFilteredNoise(now, 0.11, 680, 'lowpass', 0.22);
  }

  /**
   * 胜利结算逐星旋转重锤盖章：
   * Star 1: C5 (523.25Hz)
   * Star 2: E5 (659.25Hz)
   * Star 3: G5 + C6 (783.99Hz + 1046.5Hz) 辉煌双音和弦
   */
  public playStarStamp(starIndex: 1 | 2 | 3): void {
    this.vibrate(starIndex === 3 ? [22, 28, 36] : starIndex === 2 ? 20 : 15);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 盖章重锤落桌低频 Thump
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(145, now);
    thud.frequency.exponentialRampToValueAtTime(46, now + 0.11);
    thudGain.gain.setValueAtTime(0.28, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.13);

    const freqs =
      starIndex === 1
        ? [523.25]
        : starIndex === 2
          ? [659.25]
          : [783.99, 1046.5, 1567.98];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const amp = idx === 2 ? 0.09 : 0.22;
      const dur = starIndex === 3 ? 0.44 : 0.28;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      }
      osc.start(now);
      osc.stop(now + dur + 0.015);
    });
  }

  /**
   * 关底通关盛大凯旋铜管与水晶琶音礼赞
   */
  public playVictoryFanfare(): void {
    this.vibrate([18, 30, 18, 40]);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const arp: ReadonlyArray<{ f: number; t: number; d: number }> = [
      { f: 523.25, t: 0.0, d: 0.14 },
      { f: 659.25, t: 0.09, d: 0.14 },
      { f: 783.99, t: 0.18, d: 0.16 },
      { f: 1046.5, t: 0.28, d: 0.62 },
      { f: 783.99, t: 0.28, d: 0.58 },
      { f: 659.25, t: 0.28, d: 0.54 },
      { f: 1174.66, t: 0.34, d: 0.56 },
    ];

    for (const note of arp) {
      const start = now + note.t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.f, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + note.d);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + note.d + 0.02);
    }
  }

  /**
   * 战败沉稳低音下行终止式（克制不刺耳）
   */
  public playDefeatCadence(): void {
    this.vibrate([35, 45, 60]);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const notes: ReadonlyArray<{ f: number; t: number; d: number }> = [
      { f: 392.0, t: 0.0, d: 0.22 },
      { f: 349.23, t: 0.16, d: 0.22 },
      { f: 311.13, t: 0.32, d: 0.24 },
      { f: 261.63, t: 0.48, d: 0.55 },
    ];

    for (const note of notes) {
      const start = now + note.t;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.f, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.2, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, start + note.d);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + note.d + 0.02);
    }
  }

  /**
   * 星界祈愿星盘高速旋转上升泛音：
   * 'blue'    -> 湛蓝星辉晶簇上扬琶音
   * 'gold'    -> 璀璨金环共鸣泛音
   * 'rainbow' -> 叠加辉煌七彩大七和弦 (Cmaj9) 与雷鸣低音震动！
   */
  public playSummonSpin(tier: 'blue' | 'gold' | 'rainbow'): void {
    if (tier === 'rainbow') {
      this.vibrate([20, 22, 28, 18, 46]);
    } else if (tier === 'gold') {
      this.vibrate([14, 18, 26]);
    } else {
      this.vibrate(10);
    }

    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 1) 星盘核心高速旋转上升扫频导音
    const coreOsc = ctx.createOscillator();
    const coreHarm = ctx.createOscillator();
    const coreGain = ctx.createGain();
    const targetHz = tier === 'rainbow' ? 1567.98 : tier === 'gold' ? 1174.66 : 880.0;

    coreOsc.type = 'sine';
    coreOsc.frequency.setValueAtTime(220, now);
    coreOsc.frequency.exponentialRampToValueAtTime(targetHz, now + 0.58);

    coreHarm.type = 'triangle';
    coreHarm.frequency.setValueAtTime(330, now);
    coreHarm.frequency.exponentialRampToValueAtTime(targetHz * 1.5, now + 0.58);

    coreGain.gain.setValueAtTime(0.001, now);
    coreGain.gain.linearRampToValueAtTime(tier === 'rainbow' ? 0.16 : 0.12, now + 0.08);
    coreGain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);

    coreOsc.connect(coreGain);
    coreHarm.connect(coreGain);
    coreGain.connect(this.masterGain);
    coreOsc.start(now);
    coreHarm.start(now);
    coreOsc.stop(now + 0.66);
    coreHarm.stop(now + 0.66);

    // 2) 8 颗灵子光珠加速流转琶音
    const spinNotes =
      tier === 'rainbow'
        ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51, 1567.98, 2093.0]
        : tier === 'gold'
          ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 1975.53]
          : [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

    spinNotes.forEach((freq, idx) => {
      const start = now + idx * 0.056;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.05, start + 0.11);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(tier === 'blue' ? 0.1 : 0.13, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);

      osc.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      }
      osc.start(start);
      osc.stop(start + 0.14);
    });

    if (tier === 'gold') {
      // 金环温暖五度和声绽放
      const goldChord = [523.25, 659.25, 783.99, 1046.5];
      goldChord.forEach((freq) => {
        const start = now + 0.34;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        osc.connect(gain);
        if (this.masterGain) {
          gain.connect(this.masterGain);
        }
        osc.start(start);
        osc.stop(start + 0.44);
      });
      this.triggerFilteredNoise(now + 0.32, 0.22, 3200, 'highpass', 0.08);
    } else if (tier === 'rainbow') {
      // 3) 雷鸣低音震动 + 辉煌七彩大七和弦 (C5-E5-G5-B5-D6-G6)
      const thunderSub = ctx.createOscillator();
      const thunderGain = ctx.createGain();
      thunderSub.type = 'sine';
      thunderSub.frequency.setValueAtTime(112, now);
      thunderSub.frequency.exponentialRampToValueAtTime(34, now + 0.56);

      thunderGain.gain.setValueAtTime(0.001, now);
      thunderGain.gain.linearRampToValueAtTime(0.32, now + 0.015);
      thunderGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

      thunderSub.connect(thunderGain);
      thunderGain.connect(this.masterGain);
      thunderSub.start(now);
      thunderSub.stop(now + 0.62);

      this.triggerFilteredNoise(now, 0.36, 720, 'lowpass', 0.22, 90);
      this.triggerFilteredNoise(now + 0.3, 0.34, 3800, 'highpass', 0.11);

      const rainbowMaj7 = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
      rainbowMaj7.forEach((freq, idx) => {
        const start = now + 0.3 + idx * 0.015;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx >= 4 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(idx >= 4 ? 0.09 : 0.14, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.62);

        osc.connect(gain);
        if (this.masterGain) {
          gain.connect(this.masterGain);
        }
        osc.start(start);
        osc.stop(start + 0.64);
      });
    }
  }

  /**
   * 银卡刺啦变金卡惊喜反转音效：
   * 前段高压电流刺啦爆裂白噪 + 后段璀璨金光大三和弦反转绽放！
   */
  public playSparkFlip(): void {
    this.vibrate([16, 16, 14, 24, 42]);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 1) 银卡高压电流刺啦短路白噪 + 锯齿电弧跳变
    this.triggerFilteredNoise(now, 0.085, 3400, 'bandpass', 0.28, 1500);
    this.triggerFilteredNoise(now + 0.065, 0.095, 4600, 'highpass', 0.24);

    const zap = ctx.createOscillator();
    const zapFilter = ctx.createBiquadFilter();
    const zapGain = ctx.createGain();

    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(1880, now);
    zap.frequency.exponentialRampToValueAtTime(410, now + 0.055);
    zap.frequency.setValueAtTime(2320, now + 0.06);
    zap.frequency.exponentialRampToValueAtTime(520, now + 0.14);

    zapFilter.type = 'bandpass';
    zapFilter.frequency.setValueAtTime(2200, now);
    zapFilter.Q.setValueAtTime(4.8, now);

    zapGain.gain.setValueAtTime(0.001, now);
    zapGain.gain.linearRampToValueAtTime(0.22, now + 0.005);
    zapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    zap.connect(zapFilter);
    zapFilter.connect(zapGain);
    zapGain.connect(this.masterGain);
    zap.start(now);
    zap.stop(now + 0.16);

    // 2) 金光大三和弦华丽反转 (D大三和弦 D5 - F#5 - A5 - D6 - A6)
    const bloomStart = now + 0.145;
    const impact = ctx.createOscillator();
    const impactGain = ctx.createGain();
    impact.type = 'sine';
    impact.frequency.setValueAtTime(155, bloomStart);
    impact.frequency.exponentialRampToValueAtTime(46, bloomStart + 0.18);
    impactGain.gain.setValueAtTime(0.26, bloomStart);
    impactGain.gain.exponentialRampToValueAtTime(0.001, bloomStart + 0.2);
    impact.connect(impactGain);
    impactGain.connect(this.masterGain);
    impact.start(bloomStart);
    impact.stop(bloomStart + 0.22);

    const majorTriad = [587.33, 739.99, 880.0, 1174.66, 1760.0];
    majorTriad.forEach((freq, idx) => {
      const start = bloomStart + idx * 0.012;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx >= 3 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * 0.98, start);
      osc.frequency.exponentialRampToValueAtTime(freq, start + 0.03);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(idx >= 3 ? 0.1 : 0.17, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.52);

      osc.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      }
      osc.start(start);
      osc.stop(start + 0.54);
    });
  }

  /**
   * 秘术法师专属奥义超载解放音效：
   * 庄严蓄力低频轰鸣 + 破界星辉圣咏上扬泛音与多段触感震动
   */
  public playMageUltimate(): void {
    this.vibrate([28, 20, 36, 22, 56]);
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 1) 庄严魔力蓄力低频轰鸣与破界震击
    const subCharge = ctx.createOscillator();
    const subGain = ctx.createGain();
    subCharge.type = 'sine';
    subCharge.frequency.setValueAtTime(52, now);
    subCharge.frequency.exponentialRampToValueAtTime(108, now + 0.24);
    subCharge.frequency.setValueAtTime(148, now + 0.25);
    subCharge.frequency.exponentialRampToValueAtTime(36, now + 0.68);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.28, now + 0.18);
    subGain.gain.linearRampToValueAtTime(0.36, now + 0.26);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

    subCharge.connect(subGain);
    subGain.connect(this.masterGain);
    subCharge.start(now);
    subCharge.stop(now + 0.75);

    this.triggerFilteredNoise(now, 0.25, 420, 'lowpass', 0.2, 1250);
    this.triggerFilteredNoise(now + 0.25, 0.42, 2600, 'bandpass', 0.18, 920);

    // 2) 破界星剑圣咏上扬泛音合唱 (C4 -> G4 -> C5 -> E5 -> G5 -> C6 -> E6)
    const sacredChoir: ReadonlyArray<{ f: number; t: number; d: number; amp: number }> = [
      { f: 261.63, t: 0.08, d: 0.68, amp: 0.15 },
      { f: 392.0, t: 0.14, d: 0.64, amp: 0.15 },
      { f: 523.25, t: 0.22, d: 0.62, amp: 0.18 },
      { f: 659.25, t: 0.25, d: 0.6, amp: 0.16 },
      { f: 783.99, t: 0.28, d: 0.58, amp: 0.16 },
      { f: 1046.5, t: 0.31, d: 0.58, amp: 0.14 },
      { f: 1318.51, t: 0.34, d: 0.55, amp: 0.1 },
    ];

    for (const v of sacredChoir) {
      const start = now + v.t;
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const gain = ctx.createGain();

      oscA.type = 'triangle';
      oscA.frequency.setValueAtTime(v.f * 0.88, start);
      oscA.frequency.exponentialRampToValueAtTime(v.f, start + 0.065);

      oscB.type = 'sine';
      oscB.frequency.setValueAtTime(v.f * 1.004, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(v.amp, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + v.d);

      oscA.connect(gain);
      oscB.connect(gain);
      gain.connect(this.masterGain);
      oscA.start(start);
      oscB.start(start);
      oscA.stop(start + v.d + 0.02);
      oscB.stop(start + v.d + 0.02);
    }
  }

  /**
   * 三大元素连携反应专属音效：
   * 'melt'         -> 融化蒸汽爆裂 (重击热浪 + 高压白汽嘶鸣)
   * 'superconduct' -> 超导电磁碎裂 (磁暴电弧 + 冰甲脆裂高频泛音)
   * 'swirl'        -> 烈焰风旋扩散 (高Q值回旋风啸 + 双螺旋烈焰泛音)
   */
  public playElementalReaction(kind: ElementalReactionKind): void {
    const nowMs = performance.now();
    if (nowMs - this.lastReactionAtMs < 38) return;
    this.lastReactionAtMs = nowMs;

    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    if (kind === 'melt') {
      this.vibrate([14, 18, 24]);
      const boom = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(170, now);
      boom.frequency.exponentialRampToValueAtTime(42, now + 0.21);
      boomGain.gain.setValueAtTime(0.001, now);
      boomGain.gain.linearRampToValueAtTime(0.3, now + 0.006);
      boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      boom.connect(boomGain);
      boomGain.connect(this.masterGain);
      boom.start(now);
      boom.stop(now + 0.24);

      // 融化高压蒸汽嘶鸣与热核亮音
      this.triggerFilteredNoise(now, 0.22, 3200, 'bandpass', 0.24, 780);
      this.triggerFilteredNoise(now + 0.03, 0.16, 4400, 'highpass', 0.14);

      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(880, now);
      ping.frequency.exponentialRampToValueAtTime(1318.51, now + 0.09);
      pingGain.gain.setValueAtTime(0.001, now);
      pingGain.gain.linearRampToValueAtTime(0.16, now + 0.005);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      ping.connect(pingGain);
      pingGain.connect(this.masterGain);
      ping.start(now);
      ping.stop(now + 0.15);
      return;
    }

    if (kind === 'superconduct') {
      this.vibrate([12, 14, 20]);
      const arc = ctx.createOscillator();
      const arcFilter = ctx.createBiquadFilter();
      const arcGain = ctx.createGain();

      arc.type = 'sawtooth';
      arc.frequency.setValueAtTime(1720, now);
      arc.frequency.exponentialRampToValueAtTime(280, now + 0.13);

      arcFilter.type = 'bandpass';
      arcFilter.frequency.setValueAtTime(1950, now);
      arcFilter.frequency.exponentialRampToValueAtTime(580, now + 0.13);
      arcFilter.Q.setValueAtTime(3.6, now);

      arcGain.gain.setValueAtTime(0.001, now);
      arcGain.gain.linearRampToValueAtTime(0.2, now + 0.005);
      arcGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      arc.connect(arcFilter);
      arcFilter.connect(arcGain);
      arcGain.connect(this.masterGain);
      arc.start(now);
      arc.stop(now + 0.15);

      const shatterNotes = [1567.98, 2217.46, 2959.96];
      shatterNotes.forEach((freq, idx) => {
        const start = now + 0.018 + idx * 0.018;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.13, start + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
        osc.connect(gain);
        if (this.masterGain) {
          gain.connect(this.masterGain);
        }
        osc.start(start);
        osc.stop(start + 0.12);
      });
      this.triggerFilteredNoise(now + 0.01, 0.09, 3800, 'highpass', 0.15);
      return;
    }

    // 'swirl': 烈焰风旋扩散
    this.vibrate([10, 16, 14]);
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(4.0, now);
      filter.frequency.setValueAtTime(380, now);
      filter.frequency.exponentialRampToValueAtTime(1820, now + 0.12);
      filter.frequency.exponentialRampToValueAtTime(640, now + 0.26);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.24, now + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.28);
    }

    const swirlPair = [329.63, 493.88];
    swirlPair.forEach((baseF, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseF, now + idx * 0.02);
      osc.frequency.exponentialRampToValueAtTime(baseF * 2, now + 0.22);

      gain.gain.setValueAtTime(0.001, now + idx * 0.02);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      }
      osc.start(now + idx * 0.02);
      osc.stop(now + 0.26);
    });
  }

  // --------------------------------------------------------------------------
  // 内部底层合成工具与柔和背景音乐步进器
  // --------------------------------------------------------------------------

  private vibrate(pattern: number | number[]): void {
    if (!this.haptics || this.muted) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // 忽略桌面端或未授权 WebView 的 vibrate 限制
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0.0001 : 0.82, ctx.currentTime);

      const bgm = ctx.createGain();
      bgm.gain.setValueAtTime(0.08, ctx.currentTime);

      bgm.connect(master);
      master.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.bgmGain = bgm;
      this.noiseBuffer = this.buildNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private getReadyContext(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.35);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private triggerFilteredNoise(
    startTime: number,
    durationSec: number,
    startCutoffHz: number,
    filterType: BiquadFilterType,
    peakGain: number,
    endCutoffHz?: number,
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startCutoffHz, startTime);
    if (endCutoffHz !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, endCutoffHz), startTime + durationSec);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime);
    src.stop(startTime + durationSec + 0.01);
  }

  private startBgmLoop(mode: 'lobby' | 'battle'): void {
    this.clearBgmTimer();
    this.activeBgmMode = mode;
    this.bgmStep = 0;

    if (typeof window === 'undefined') return;
    const stepMs = mode === 'lobby' ? 280 : 220;

    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(mode === 'lobby' ? 0.075 : 0.085, now, 0.08);
    }

    this.bgmTimerId = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.bgmGain) return;
      const now = this.ctx.currentTime;
      const seq = mode === 'lobby' ? LOBBY_ARP_SEMITONES : BATTLE_ARP_SEMITONES;
      const semi = seq[this.bgmStep % seq.length] ?? 0;
      const rootHz = mode === 'lobby' ? 261.63 : 196.0;
      const freq = rootHz * Math.pow(2, semi / 12);

      // 轻柔竖琴/秘术水晶拨弦
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = mode === 'lobby' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const noteDur = mode === 'lobby' ? 0.34 : 0.21;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.55, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + noteDur);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + noteDur + 0.02);

      // 每 4 拍铺一层温暖根音衬底
      if (this.bgmStep % 4 === 0) {
        const bass = this.ctx.createOscillator();
        const bassGain = this.ctx.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(rootHz * 0.5, now);
        bassGain.gain.setValueAtTime(0.001, now);
        bassGain.gain.linearRampToValueAtTime(0.42, now + 0.03);
        bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        bass.connect(bassGain);
        bassGain.connect(this.bgmGain);
        bass.start(now);
        bass.stop(now + 0.75);
      }

      this.bgmStep++;
    }, stepMs);
  }

  private clearBgmTimer(): void {
    if (this.bgmTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimerId);
    }
    this.bgmTimerId = null;
    this.activeBgmMode = null;
  }
}

export const soundDirector = new SoundDirector();
