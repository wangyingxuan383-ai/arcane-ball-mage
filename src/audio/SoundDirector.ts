// ============================================================================
// 《秘术弹珠法师》v6.0 程序化多秘境音乐组曲、独立音源控制、iOS 中断自愈与原生触感引擎
// - 80ms / 0.18s WebAudio ctx.currentTime 零抖动前瞻调度器 + Suite 交叉淡入淡出
// - 6 套 16 小节 (~30–36s) 多声部氛围组曲 (暖色低通 Pad + 表现力贝斯 + 律动脉冲 + 主题旋律)
// - BGM / SFX 独立静音开关 + @capacitor/haptics 45ms 节流原生触感（与音频静音彻底解耦）
// - iOS / WebView 'interrupted' 锁屏/来电唤醒自愈与持久生命周期监听
// ============================================================================

import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import type { BattleMode, BoardPropKind, ElementalReactionKind } from '../core/contracts';

const PENTATONIC_2OCT: readonly number[] = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export type MusicSuiteId =
  | 'lobby'
  | 'crypt_dungeon'
  | 'frost_ocean'
  | 'lava_desert'
  | 'forest_astral'
  | 'boss_climax';

export interface SoundConfig {
  muted: boolean;
  bgmMuted?: boolean;
  sfxMuted?: boolean;
  haptics: boolean;
}

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

interface MelodyNoteEvent {
  readonly step: number; // 0..15 within bar
  readonly semi: number; // semitone offset from suite rootMidi
  readonly durSteps: number;
  readonly vel: number;
}

interface MusicSuiteBlueprint {
  readonly id: MusicSuiteId;
  readonly bpm: number; // 108..128 BPM -> 16 bars = 30.0s..35.56s loop
  readonly rootMidi: number;
  readonly busCutoffHz: number;
  readonly padCutoffLowHz: number;
  readonly padCutoffHighHz: number;
  readonly padGain: number;
  readonly padWave: OscillatorType;
  readonly bassStyle: 'warm_pedal' | 'dorian_pizz' | 'ocean_sub' | 'hijaz_drive' | 'wood_pluck' | 'boss_ostinato';
  readonly arpStyle: 'celesta_harp' | 'crystal_bell' | 'ice_chime' | 'marimba' | 'music_box' | 'heroic_arp';
  readonly leadStyle: 'lydian_flute' | 'mystic_bell' | 'glass_chime' | 'desert_brass' | 'wood_flute' | 'heroic_lead';
  readonly pulseStyle: 'air_shaker' | 'dungeon_tom' | 'water_drop' | 'frame_drum' | 'clockwork_tick' | 'war_timpani';
  readonly barChords: readonly (readonly number[])[]; // 16 bars of chord voicings (offsets from rootMidi)
  readonly barBassSemis: readonly number[]; // 16 bars of bass roots (offsets from rootMidi - 24)
  readonly bassStepPattern: readonly number[]; // 16 step velocities (negative = +7/+12 fifth/octave leap)
  readonly arpStepPattern: readonly number[]; // 16 step chord-tone indices (-1 = rest)
  readonly barMelodies: readonly (readonly MelodyNoteEvent[])[]; // 16 bars of melodic phrases
}

interface ActiveSuiteBus {
  readonly suiteId: MusicSuiteId;
  readonly gain: GainNode;
  readonly filter: BiquadFilterNode;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * 根据秘境编号 (1..10)、首领波次与战斗模式解析对应的音乐组曲：
 * - Realm 10 虚空裂隙 / Boss 波次 / 每日悬赏 ('daily_bounty') -> 'boss_climax'
 * - Realms 1 & 5 -> 'crypt_dungeon'
 * - Realms 2 & 7 -> 'frost_ocean'
 * - Realms 3 & 8 -> 'lava_desert'
 * - Realms 4, 6 & 9 -> 'forest_astral'
 */
export function resolveBattleMusicSuite(
  realmId: number,
  isBossWave: boolean,
  mode?: BattleMode,
): MusicSuiteId {
  if (mode === 'daily_bounty' || isBossWave) {
    return 'boss_climax';
  }
  const safeRealm = Number.isFinite(realmId) ? Math.floor(realmId) : 1;
  const normRealm = safeRealm >= 1 ? ((safeRealm - 1) % 10) + 1 : 1;
  if (normRealm === 10) return 'boss_climax';
  if (normRealm === 1 || normRealm === 5) return 'crypt_dungeon';
  if (normRealm === 2 || normRealm === 7) return 'frost_ocean';
  if (normRealm === 3 || normRealm === 8) return 'lava_desert';
  return 'forest_astral';
}

// ============================================================================
// 6 套 16 小节 (~30–36 秒循环) 多秘境程序化交响合成蓝图
// ============================================================================
const SUITE_BLUEPRINTS: Record<MusicSuiteId, MusicSuiteBlueprint> = {
  // 1. 'lobby' — 天空圣殿 (F Lydian / Cmaj9, 108 BPM -> 16 bars = 35.56s)
  lobby: {
    id: 'lobby',
    bpm: 108,
    rootMidi: 60, // C4
    busCutoffHz: 3400,
    padCutoffLowHz: 820,
    padCutoffHighHz: 1480,
    padGain: 0.11,
    padWave: 'triangle',
    bassStyle: 'warm_pedal',
    arpStyle: 'celesta_harp',
    leadStyle: 'lydian_flute',
    pulseStyle: 'air_shaker',
    barChords: [
      [5, 9, 12, 16],  // Bar 1: Fmaj7
      [5, 9, 14, 19],  // Bar 2: Fmaj9(#11)
      [4, 7, 11, 14],  // Bar 3: Em7
      [9, 12, 16, 19], // Bar 4: Am7
      [2, 5, 9, 12],   // Bar 5: Dm7
      [7, 11, 14, 16], // Bar 6: G13sus4
      [0, 4, 7, 11],   // Bar 7: Cmaj7
      [0, 4, 9, 14],   // Bar 8: C6/9
      [5, 9, 12, 16],  // Bar 9: Fmaj7
      [7, 11, 14, 19], // Bar 10: G6
      [4, 7, 11, 16],  // Bar 11: Em9
      [9, 12, 16, 21], // Bar 12: Am9
      [2, 5, 9, 16],   // Bar 13: Dm9
      [5, 9, 12, 19],  // Bar 14: Fmaj9/G
      [0, 4, 7, 14],   // Bar 15: Cadd9
      [0, 7, 11, 16],  // Bar 16: Cmaj7
    ],
    barBassSemis: [5, 5, 4, 9, 2, 7, 0, 0, 5, 7, 4, 9, 2, 7, 0, 0],
    bassStepPattern: [0.95, 0, 0, 0, 0, 0, 0, 0, 0.62, 0, 0, 0, -0.52, 0, 0, 0],
    arpStepPattern: [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 3, 4, 5, 4, 2, -1],
    barMelodies: [
      [{ step: 0, semi: 16, durSteps: 6, vel: 0.72 }, { step: 8, semi: 19, durSteps: 6, vel: 0.68 }],
      [{ step: 2, semi: 21, durSteps: 5, vel: 0.74 }, { step: 8, semi: 19, durSteps: 4, vel: 0.64 }, { step: 12, semi: 16, durSteps: 4, vel: 0.6 }],
      [{ step: 0, semi: 14, durSteps: 8, vel: 0.7 }, { step: 10, semi: 16, durSteps: 6, vel: 0.64 }],
      [{ step: 0, semi: 12, durSteps: 10, vel: 0.65 }],
      [{ step: 2, semi: 14, durSteps: 4, vel: 0.68 }, { step: 6, semi: 16, durSteps: 4, vel: 0.72 }, { step: 10, semi: 19, durSteps: 6, vel: 0.76 }],
      [{ step: 0, semi: 16, durSteps: 6, vel: 0.7 }, { step: 8, semi: 14, durSteps: 8, vel: 0.66 }],
      [{ step: 0, semi: 12, durSteps: 12, vel: 0.72 }],
      [], // Gentle breathing bar
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.76 }, { step: 6, semi: 21, durSteps: 4, vel: 0.74 }, { step: 10, semi: 24, durSteps: 6, vel: 0.8 }],
      [{ step: 0, semi: 23, durSteps: 6, vel: 0.76 }, { step: 8, semi: 19, durSteps: 8, vel: 0.7 }],
      [{ step: 2, semi: 16, durSteps: 6, vel: 0.72 }, { step: 8, semi: 19, durSteps: 4, vel: 0.68 }, { step: 12, semi: 16, durSteps: 4, vel: 0.64 }],
      [{ step: 0, semi: 14, durSteps: 8, vel: 0.68 }, { step: 10, semi: 12, durSteps: 6, vel: 0.62 }],
      [{ step: 0, semi: 16, durSteps: 4, vel: 0.72 }, { step: 4, semi: 17, durSteps: 4, vel: 0.74 }, { step: 8, semi: 21, durSteps: 8, vel: 0.78 }],
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.74 }, { step: 8, semi: 16, durSteps: 4, vel: 0.68 }, { step: 12, semi: 14, durSteps: 4, vel: 0.65 }],
      [{ step: 0, semi: 16, durSteps: 12, vel: 0.75 }],
      [], // Serene cadence bar
    ],
  },

  // 2. 'crypt_dungeon' — 幽暗石牢 & 永夜王座 (D Dorian, 112 BPM -> 16 bars = 34.29s)
  crypt_dungeon: {
    id: 'crypt_dungeon',
    bpm: 112,
    rootMidi: 62, // D4
    busCutoffHz: 2950,
    padCutoffLowHz: 620,
    padCutoffHighHz: 1120,
    padGain: 0.1,
    padWave: 'triangle',
    bassStyle: 'dorian_pizz',
    arpStyle: 'crystal_bell',
    leadStyle: 'mystic_bell',
    pulseStyle: 'dungeon_tom',
    barChords: [
      [0, 3, 7, 14],   // Dm9
      [0, 3, 9, 12],   // Dm6/9 (Dorian natural 6th B!)
      [-2, 2, 5, 9],   // Cmaj7/D -> C triad
      [-4, 0, 3, 7],   // Bbmaj7
      [0, 3, 7, 10],   // Dm7
      [5, 9, 12, 16],  // G9 (Dorian IV7)
      [-4, 0, 5, 9],   // Bb6
      [-5, 1, 4, 7],   // A7b9
      [5, 8, 12, 15],  // Gm7
      [0, 3, 7, 12],   // Dm/F
      [1, 5, 8, 12],   // Ebmaj7 (Neapolitan dark color)
      [-5, 0, 4, 7],   // A7sus4 -> A7
      [0, 3, 7, 14],   // Dm9
      [5, 9, 12, 14],  // G6
      [-4, 0, 3, 9],   // Bbmaj13
      [-5, 1, 4, 9],   // A7alt
    ],
    barBassSemis: [0, 0, -2, -4, 0, 5, -4, -5, 5, 3, 1, -5, 0, 5, -4, -5],
    bassStepPattern: [0.92, 0, 0, 0.58, 0, 0, 0.76, 0, 0.84, 0, 0, 0.54, 0, 0, -0.68, 0],
    arpStepPattern: [0, -1, 2, 3, -1, 1, 4, -1, 3, -1, 2, 0, -1, 1, -1, -1],
    barMelodies: [
      [{ step: 0, semi: 12, durSteps: 6, vel: 0.74 }, { step: 8, semi: 14, durSteps: 4, vel: 0.68 }, { step: 12, semi: 15, durSteps: 4, vel: 0.72 }],
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.78 }, { step: 8, semi: 15, durSteps: 4, vel: 0.68 }, { step: 12, semi: 14, durSteps: 4, vel: 0.62 }],
      [{ step: 2, semi: 12, durSteps: 6, vel: 0.7 }, { step: 10, semi: 10, durSteps: 6, vel: 0.66 }],
      [{ step: 0, semi: 9, durSteps: 10, vel: 0.68 }], // Dorian F# / B color note
      [{ step: 0, semi: 12, durSteps: 4, vel: 0.72 }, { step: 6, semi: 15, durSteps: 4, vel: 0.74 }, { step: 10, semi: 19, durSteps: 6, vel: 0.78 }],
      [{ step: 0, semi: 21, durSteps: 6, vel: 0.8 }, { step: 8, semi: 19, durSteps: 8, vel: 0.72 }],
      [{ step: 2, semi: 17, durSteps: 6, vel: 0.72 }, { step: 8, semi: 15, durSteps: 4, vel: 0.68 }, { step: 12, semi: 14, durSteps: 4, vel: 0.65 }],
      [{ step: 0, semi: 13, durSteps: 10, vel: 0.7 }],
      [{ step: 0, semi: 15, durSteps: 6, vel: 0.76 }, { step: 6, semi: 17, durSteps: 4, vel: 0.74 }, { step: 10, semi: 20, durSteps: 6, vel: 0.78 }],
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.76 }, { step: 8, semi: 15, durSteps: 8, vel: 0.7 }],
      [{ step: 0, semi: 13, durSteps: 6, vel: 0.74 }, { step: 8, semi: 12, durSteps: 4, vel: 0.68 }, { step: 12, semi: 8, durSteps: 4, vel: 0.65 }],
      [{ step: 0, semi: 7, durSteps: 12, vel: 0.72 }],
      [{ step: 2, semi: 12, durSteps: 4, vel: 0.72 }, { step: 6, semi: 14, durSteps: 4, vel: 0.72 }, { step: 10, semi: 15, durSteps: 6, vel: 0.76 }],
      [{ step: 0, semi: 9, durSteps: 6, vel: 0.74 }, { step: 8, semi: 14, durSteps: 8, vel: 0.72 }],
      [{ step: 0, semi: 12, durSteps: 8, vel: 0.72 }, { step: 10, semi: 10, durSteps: 6, vel: 0.66 }],
      [{ step: 0, semi: 7, durSteps: 10, vel: 0.66 }],
    ],
  },

  // 3. 'frost_ocean' — 凛冬古墓 & 深海沉城 (C Aeolian / Ab Lydian, 110 BPM -> 16 bars = 34.91s)
  frost_ocean: {
    id: 'frost_ocean',
    bpm: 110,
    rootMidi: 60, // C4
    busCutoffHz: 3500,
    padCutoffLowHz: 520,
    padCutoffHighHz: 1520,
    padGain: 0.115,
    padWave: 'triangle',
    bassStyle: 'ocean_sub',
    arpStyle: 'ice_chime',
    leadStyle: 'glass_chime',
    pulseStyle: 'water_drop',
    barChords: [
      [0, 3, 7, 14],   // Cm9
      [0, 5, 7, 10],   // Cm11
      [-4, 0, 3, 7],   // Abmaj7
      [-4, 0, 3, 10],  // Abmaj9
      [5, 8, 12, 15],  // Fm7
      [3, 7, 10, 14],  // Ebmaj7
      [-2, 2, 5, 10],  // Bb6
      [7, 12, 14, 17], // G7sus4 -> G7
      [3, 7, 10, 14],  // Ebmaj7
      [-2, 2, 5, 9],   // Bbadd9
      [-4, 0, 3, 11],  // Abmaj7(#11)
      [0, 3, 7, 10],   // Cm7
      [5, 8, 12, 19],  // Fm9
      [-4, 0, 3, 7],   // Abmaj7
      [2, 5, 8, 12],   // Dm7b5
      [7, 11, 14, 15], // G7b9
    ],
    barBassSemis: [0, 0, -4, -4, 5, 3, -2, 7, 3, -2, -4, 0, 5, -4, 2, 7],
    bassStepPattern: [0.92, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.65, 0, 0, 0, 0, 0],
    arpStepPattern: [0, 2, 3, -1, 4, 3, -1, 2, 1, 3, 5, -1, 4, -1, 2, -1],
    barMelodies: [
      [{ step: 0, semi: 19, durSteps: 8, vel: 0.74 }, { step: 10, semi: 15, durSteps: 6, vel: 0.68 }],
      [{ step: 2, semi: 14, durSteps: 6, vel: 0.72 }, { step: 10, semi: 12, durSteps: 6, vel: 0.66 }],
      [{ step: 0, semi: 15, durSteps: 6, vel: 0.76 }, { step: 8, semi: 19, durSteps: 4, vel: 0.72 }, { step: 12, semi: 22, durSteps: 4, vel: 0.76 }],
      [{ step: 0, semi: 19, durSteps: 12, vel: 0.7 }],
      [{ step: 0, semi: 17, durSteps: 6, vel: 0.74 }, { step: 6, semi: 15, durSteps: 4, vel: 0.7 }, { step: 10, semi: 12, durSteps: 6, vel: 0.68 }],
      [{ step: 0, semi: 15, durSteps: 8, vel: 0.72 }, { step: 10, semi: 14, durSteps: 6, vel: 0.68 }],
      [{ step: 0, semi: 10, durSteps: 12, vel: 0.66 }],
      [], // Deep oceanic swell breath
      [{ step: 0, semi: 22, durSteps: 6, vel: 0.78 }, { step: 6, semi: 24, durSteps: 4, vel: 0.8 }, { step: 10, semi: 19, durSteps: 6, vel: 0.74 }],
      [{ step: 0, semi: 22, durSteps: 8, vel: 0.75 }, { step: 10, semi: 17, durSteps: 6, vel: 0.7 }],
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.76 }, { step: 8, semi: 15, durSteps: 4, vel: 0.72 }, { step: 12, semi: 14, durSteps: 4, vel: 0.68 }],
      [{ step: 0, semi: 15, durSteps: 12, vel: 0.72 }],
      [{ step: 2, semi: 17, durSteps: 6, vel: 0.74 }, { step: 8, semi: 20, durSteps: 8, vel: 0.78 }],
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.75 }, { step: 8, semi: 15, durSteps: 8, vel: 0.7 }],
      [{ step: 0, semi: 14, durSteps: 8, vel: 0.7 }, { step: 8, semi: 12, durSteps: 8, vel: 0.68 }],
      [{ step: 0, semi: 11, durSteps: 10, vel: 0.66 }],
    ],
  },

  // 4. 'lava_desert' — 炽焰矿坑 & 流沙王陵 (E Hijaz / Phrygian Dominant, 120 BPM -> 16 bars = 32.00s)
  lava_desert: {
    id: 'lava_desert',
    bpm: 120,
    rootMidi: 64, // E4 (Hijaz: 0, 1, 4, 5, 7, 8, 10 -> E, F, G#, A, B, C, D)
    busCutoffHz: 3100,
    padCutoffLowHz: 720,
    padCutoffHighHz: 1320,
    padGain: 0.095,
    padWave: 'triangle',
    bassStyle: 'hijaz_drive',
    arpStyle: 'marimba',
    leadStyle: 'desert_brass',
    pulseStyle: 'frame_drum',
    barChords: [
      [0, 4, 7, 10],   // E7
      [0, 1, 4, 7],    // E(b9) Hijaz
      [1, 5, 8, 12],   // Fmaj7
      [0, 4, 7, 12],   // E
      [-2, 2, 5, 9],   // Dm
      [1, 5, 9, 12],   // F6
      [0, 5, 7, 10],   // E7sus4
      [0, 4, 7, 10],   // E7
      [5, 8, 12, 16],  // Am(add9)
      [3, 7, 10, 14],  // G (modal contrast)
      [1, 5, 8, 11],   // Fmaj7(#11)
      [0, 4, 7, 13],   // E7b9
      [-2, 1, 5, 8],   // Bdim/D -> Dm(b6)
      [1, 4, 8, 12],   // Faug/E -> Hijaz cluster
      [0, 4, 7, 10],   // E7
      [0, 4, 7, 12],   // E
    ],
    barBassSemis: [0, 0, 1, 0, -2, 1, 0, 0, 5, 3, 1, 0, -2, 1, 0, 0],
    // Classic 3+3+2 tresillo / Middle-Eastern rhythmic drive!
    bassStepPattern: [0.95, 0, 0, 0.78, 0, 0, 0.86, 0, 0.9, 0, 0, -0.72, 0, 0, 0.76, 0],
    arpStepPattern: [0, 1, 2, 0, 3, 2, 1, -1, 0, 2, 3, 4, 3, 2, 1, -1],
    barMelodies: [
      [{ step: 0, semi: 7, durSteps: 4, vel: 0.78 }, { step: 4, semi: 8, durSteps: 2, vel: 0.74 }, { step: 6, semi: 7, durSteps: 4, vel: 0.76 }, { step: 10, semi: 4, durSteps: 6, vel: 0.8 }],
      [{ step: 0, semi: 5, durSteps: 4, vel: 0.76 }, { step: 4, semi: 4, durSteps: 4, vel: 0.78 }, { step: 8, semi: 1, durSteps: 4, vel: 0.76 }, { step: 12, semi: 0, durSteps: 4, vel: 0.74 }],
      [{ step: 0, semi: 1, durSteps: 6, vel: 0.78 }, { step: 6, semi: 4, durSteps: 4, vel: 0.8 }, { step: 10, semi: 5, durSteps: 6, vel: 0.82 }],
      [{ step: 0, semi: 4, durSteps: 12, vel: 0.78 }],
      [{ step: 2, semi: 10, durSteps: 4, vel: 0.78 }, { step: 6, semi: 8, durSteps: 4, vel: 0.76 }, { step: 10, semi: 7, durSteps: 6, vel: 0.8 }],
      [{ step: 0, semi: 8, durSteps: 6, vel: 0.78 }, { step: 6, semi: 5, durSteps: 4, vel: 0.74 }, { step: 10, semi: 4, durSteps: 6, vel: 0.78 }],
      [{ step: 0, semi: 5, durSteps: 6, vel: 0.76 }, { step: 8, semi: 7, durSteps: 8, vel: 0.78 }],
      [{ step: 0, semi: 4, durSteps: 10, vel: 0.74 }],
      [{ step: 0, semi: 12, durSteps: 6, vel: 0.84 }, { step: 6, semi: 10, durSteps: 4, vel: 0.8 }, { step: 10, semi: 8, durSteps: 6, vel: 0.82 }],
      [{ step: 0, semi: 10, durSteps: 6, vel: 0.82 }, { step: 6, semi: 7, durSteps: 4, vel: 0.78 }, { step: 10, semi: 12, durSteps: 6, vel: 0.84 }],
      [{ step: 0, semi: 8, durSteps: 4, vel: 0.8 }, { step: 4, semi: 7, durSteps: 4, vel: 0.78 }, { step: 8, semi: 5, durSteps: 4, vel: 0.76 }, { step: 12, semi: 4, durSteps: 4, vel: 0.8 }],
      [{ step: 0, semi: 7, durSteps: 10, vel: 0.8 }],
      [{ step: 0, semi: 5, durSteps: 4, vel: 0.76 }, { step: 4, semi: 7, durSteps: 4, vel: 0.78 }, { step: 8, semi: 8, durSteps: 8, vel: 0.82 }],
      [{ step: 0, semi: 7, durSteps: 4, vel: 0.8 }, { step: 4, semi: 4, durSteps: 4, vel: 0.82 }, { step: 8, semi: 1, durSteps: 8, vel: 0.78 }],
      [{ step: 0, semi: 4, durSteps: 6, vel: 0.8 }, { step: 6, semi: 1, durSteps: 4, vel: 0.76 }, { step: 10, semi: 0, durSteps: 6, vel: 0.8 }],
      [{ step: 0, semi: 0, durSteps: 12, vel: 0.74 }],
    ],
  },

  // 5. 'forest_astral' — 迷雾神庙、星界浮岛 & 发条雷城 (E Minor Pentatonic / G Lydian, 118 BPM -> 16 bars = 32.54s)
  forest_astral: {
    id: 'forest_astral',
    bpm: 118,
    rootMidi: 64, // E4 (G major / E minor9 astral clockwork)
    busCutoffHz: 3400,
    padCutoffLowHz: 780,
    padCutoffHighHz: 1450,
    padGain: 0.1,
    padWave: 'triangle',
    bassStyle: 'wood_pluck',
    arpStyle: 'music_box',
    leadStyle: 'wood_flute',
    pulseStyle: 'clockwork_tick',
    barChords: [
      [0, 3, 7, 14],   // Em9
      [-4, 0, 4, 11],  // Cmaj9
      [3, 7, 11, 14],  // Gmaj7
      [-2, 2, 6, 9],   // D6
      [0, 3, 7, 10],   // Em7
      [-4, 0, 3, 7],   // Cm/Eb -> astral modal shimmer -> Cmaj7#11: [-4, 0, 6, 11]
      [3, 7, 10, 14],  // G6/9
      [-2, 3, 7, 9],   // D9sus4
      [5, 8, 12, 16],  // Am9 (5, 9, 12, 16 -> A, C#, E? wait: E4+5=A4, +8=C5, +12=E5, +19=B5!)
      [7, 10, 14, 17], // Bm7
      [-4, 0, 6, 11],  // Cmaj7(#11)
      [-2, 2, 6, 11],  // D13
      [0, 3, 7, 14],   // Em9
      [-4, 0, 4, 7],   // Cmaj7
      [5, 8, 12, 15],  // Am7
      [-1, 3, 6, 10],  // B7(#9) -> resolves cleanly back to Em9!
    ],
    barBassSemis: [0, -4, 3, -2, 0, -4, 3, -2, 5, 7, -4, -2, 0, -4, 5, -1],
    bassStepPattern: [0.88, 0, 0, 0, 0.56, 0, 0, 0, 0.78, 0, 0, 0, -0.62, 0, 0, 0],
    arpStepPattern: [0, 2, 3, 1, 4, 2, 3, 1, 0, 3, 4, 2, 5, 3, 2, -1],
    barMelodies: [
      [{ step: 0, semi: 7, durSteps: 4, vel: 0.74 }, { step: 4, semi: 10, durSteps: 4, vel: 0.72 }, { step: 8, semi: 12, durSteps: 4, vel: 0.76 }, { step: 12, semi: 14, durSteps: 4, vel: 0.78 }],
      [{ step: 0, semi: 15, durSteps: 6, vel: 0.78 }, { step: 8, semi: 14, durSteps: 4, vel: 0.74 }, { step: 12, semi: 10, durSteps: 4, vel: 0.7 }],
      [{ step: 0, semi: 12, durSteps: 6, vel: 0.74 }, { step: 6, semi: 10, durSteps: 4, vel: 0.7 }, { step: 10, semi: 7, durSteps: 6, vel: 0.72 }],
      [{ step: 0, semi: 9, durSteps: 10, vel: 0.68 }],
      [{ step: 2, semi: 12, durSteps: 4, vel: 0.74 }, { step: 6, semi: 14, durSteps: 4, vel: 0.76 }, { step: 10, semi: 19, durSteps: 6, vel: 0.82 }],
      [{ step: 0, semi: 18, durSteps: 6, vel: 0.78 }, { step: 8, semi: 15, durSteps: 4, vel: 0.74 }, { step: 12, semi: 14, durSteps: 4, vel: 0.72 }],
      [{ step: 0, semi: 12, durSteps: 8, vel: 0.74 }, { step: 10, semi: 10, durSteps: 6, vel: 0.68 }],
      [], // Clockwork tick interlude
      [{ step: 0, semi: 15, durSteps: 6, vel: 0.78 }, { step: 6, semi: 14, durSteps: 4, vel: 0.74 }, { step: 10, semi: 12, durSteps: 6, vel: 0.76 }],
      [{ step: 0, semi: 14, durSteps: 6, vel: 0.78 }, { step: 8, semi: 19, durSteps: 8, vel: 0.82 }],
      [{ step: 0, semi: 18, durSteps: 6, vel: 0.8 }, { step: 6, semi: 15, durSteps: 4, vel: 0.76 }, { step: 10, semi: 14, durSteps: 6, vel: 0.74 }],
      [{ step: 0, semi: 14, durSteps: 12, vel: 0.74 }],
      [{ step: 0, semi: 19, durSteps: 4, vel: 0.82 }, { step: 4, semi: 15, durSteps: 4, vel: 0.78 }, { step: 8, semi: 14, durSteps: 4, vel: 0.76 }, { step: 12, semi: 12, durSteps: 4, vel: 0.74 }],
      [{ step: 0, semi: 15, durSteps: 6, vel: 0.78 }, { step: 8, semi: 12, durSteps: 8, vel: 0.74 }],
      [{ step: 0, semi: 10, durSteps: 6, vel: 0.72 }, { step: 8, semi: 12, durSteps: 8, vel: 0.74 }],
      [{ step: 0, semi: 11, durSteps: 10, vel: 0.72 }],
    ],
  },

  // 6. 'boss_climax' — 第10界虚空裂隙、首领决战 & 每日悬赏 (C Harmonic Minor Heroic, 128 BPM -> 16 bars = 30.00s)
  boss_climax: {
    id: 'boss_climax',
    bpm: 128,
    rootMidi: 60, // C4
    busCutoffHz: 3600,
    padCutoffLowHz: 880,
    padCutoffHighHz: 1820,
    padGain: 0.115,
    padWave: 'sawtooth',
    bassStyle: 'boss_ostinato',
    arpStyle: 'heroic_arp',
    leadStyle: 'heroic_lead',
    pulseStyle: 'war_timpani',
    barChords: [
      [0, 3, 7, 12],   // Cm
      [0, 3, 7, 14],   // Cm(add9)
      [-4, 0, 3, 7],   // Abmaj7
      [5, 8, 12, 15],  // Fm7
      [0, 3, 7, 12],   // Cm
      [-2, 2, 5, 10],  // Bb
      [-4, 0, 3, 8],   // Ab
      [-5, -1, 2, 8],  // G7b9
      [0, 3, 7, 15],   // Cm (Heroic B-section!)
      [-2, 2, 5, 12],  // Bb(add9)
      [-4, 0, 3, 10],  // Abmaj9
      [-5, -1, 2, 7],  // G7
      [5, 8, 12, 17],  // Fm
      [0, 3, 7, 12],   // Cm/Eb
      [2, 5, 8, 14],   // Dm7b5
      [-5, -1, 2, 8],  // G7b9
    ],
    barBassSemis: [0, 0, -4, 5, 0, -2, -4, -5, 0, -2, -4, -5, 5, 3, 2, -5],
    // Driving 8th/16th ostinato + octave leaps!
    bassStepPattern: [1.0, 0, 0.72, 0, -0.82, 0, 0.74, 0, 0.94, 0, 0.72, 0, -0.86, 0, 0.78, 0.68],
    arpStepPattern: [0, 1, 2, 3, 0, 1, 2, 4, 0, 2, 3, 4, 3, 2, 1, 2],
    barMelodies: [
      [{ step: 0, semi: 12, durSteps: 6, vel: 0.86 }, { step: 6, semi: 14, durSteps: 2, vel: 0.8 }, { step: 8, semi: 15, durSteps: 8, vel: 0.9 }],
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.9 }, { step: 6, semi: 17, durSteps: 2, vel: 0.82 }, { step: 8, semi: 15, durSteps: 4, vel: 0.86 }, { step: 12, semi: 14, durSteps: 4, vel: 0.82 }],
      [{ step: 0, semi: 15, durSteps: 6, vel: 0.88 }, { step: 6, semi: 12, durSteps: 4, vel: 0.82 }, { step: 10, semi: 19, durSteps: 6, vel: 0.92 }],
      [{ step: 0, semi: 17, durSteps: 8, vel: 0.88 }, { step: 8, semi: 15, durSteps: 4, vel: 0.82 }, { step: 12, semi: 14, durSteps: 4, vel: 0.84 }],
      [{ step: 0, semi: 12, durSteps: 4, vel: 0.86 }, { step: 4, semi: 15, durSteps: 4, vel: 0.88 }, { step: 8, semi: 19, durSteps: 8, vel: 0.92 }],
      [{ step: 0, semi: 22, durSteps: 6, vel: 0.92 }, { step: 6, semi: 19, durSteps: 4, vel: 0.86 }, { step: 10, semi: 17, durSteps: 6, vel: 0.86 }],
      [{ step: 0, semi: 20, durSteps: 8, vel: 0.9 }, { step: 8, semi: 19, durSteps: 4, vel: 0.86 }, { step: 12, semi: 17, durSteps: 4, vel: 0.84 }],
      [{ step: 0, semi: 19, durSteps: 8, vel: 0.9 }, { step: 8, semi: 11, durSteps: 8, vel: 0.88 }], // Harmonic minor B natural leading tone!
      [{ step: 0, semi: 24, durSteps: 6, vel: 0.95 }, { step: 6, semi: 22, durSteps: 2, vel: 0.88 }, { step: 8, semi: 19, durSteps: 8, vel: 0.92 }],
      [{ step: 0, semi: 22, durSteps: 6, vel: 0.92 }, { step: 6, semi: 20, durSteps: 2, vel: 0.86 }, { step: 8, semi: 17, durSteps: 8, vel: 0.88 }],
      [{ step: 0, semi: 20, durSteps: 6, vel: 0.9 }, { step: 6, semi: 19, durSteps: 2, vel: 0.86 }, { step: 8, semi: 15, durSteps: 4, vel: 0.86 }, { step: 12, semi: 19, durSteps: 4, vel: 0.9 }],
      [{ step: 0, semi: 23, durSteps: 12, vel: 0.92 }],
      [{ step: 0, semi: 20, durSteps: 4, vel: 0.9 }, { step: 4, semi: 19, durSteps: 4, vel: 0.88 }, { step: 8, semi: 17, durSteps: 4, vel: 0.86 }, { step: 12, semi: 15, durSteps: 4, vel: 0.88 }],
      [{ step: 0, semi: 19, durSteps: 6, vel: 0.92 }, { step: 6, semi: 15, durSteps: 4, vel: 0.86 }, { step: 10, semi: 12, durSteps: 6, vel: 0.88 }],
      [{ step: 0, semi: 17, durSteps: 6, vel: 0.88 }, { step: 6, semi: 15, durSteps: 4, vel: 0.84 }, { step: 10, semi: 14, durSteps: 6, vel: 0.88 }],
      [{ step: 0, semi: 11, durSteps: 8, vel: 0.88 }, { step: 8, semi: 14, durSteps: 8, vel: 0.9 }],
    ],
  },
};

export class SoundDirector {
  private static readonly SCHEDULER_INTERVAL_MS = 80;
  private static readonly SCHEDULE_AHEAD_SEC = 0.18;
  private static readonly STEPS_PER_BAR = 16;
  private static readonly TOTAL_BARS = 16;
  private static readonly TOTAL_STEPS = SoundDirector.STEPS_PER_BAR * SoundDirector.TOTAL_BARS; // 256
  private static readonly BGM_TARGET_GAIN = 0.25;
  private static readonly SFX_TARGET_GAIN = 0.82;
  private static readonly HAPTIC_THROTTLE_MS = 45;

  private ctx: AudioContext | null = null;
  private sfxMasterGain: GainNode | null = null;
  private bgmMasterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private bgmMuted = false;
  private sfxMuted = false;
  private haptics = true;
  private backgroundSuspended = false;
  private lifecycleBound = false;
  private hardwareUnlocked = false;

  private desiredBgmMode: 'lobby' | 'battle' | null = null;
  private desiredSuite: MusicSuiteId | null = null;
  private battleContext: { realmId: number; isBossWave: boolean; mode?: BattleMode } = {
    realmId: 1,
    isBossWave: false,
    mode: 'campaign',
  };

  private activeSuiteBus: ActiveSuiteBus | null = null;
  private bgmSchedulerId: ReturnType<typeof setInterval> | null = null;
  private bgmCurrentStep = 0;
  private bgmNextStepTime = 0;

  // 并发限流、触感节流与拉链状态
  private lastHapticAtMs = -100;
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

  // --------------------------------------------------------------------------
  // 独立音源开关、触感配置与多秘境 BGM 切换接口
  // --------------------------------------------------------------------------

  public setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;

    if (this.ctx && this.bgmMasterGain) {
      const now = this.ctx.currentTime;
      this.bgmMasterGain.gain.cancelScheduledValues(now);
      this.bgmMasterGain.gain.setTargetAtTime(
        muted ? 0.0001 : SoundDirector.BGM_TARGET_GAIN,
        now,
        0.045,
      );
    }

    if (muted || this.backgroundSuspended) {
      this.stopSchedulerIntervalOnly();
    } else if (this.desiredBgmMode !== null && this.desiredSuite !== null) {
      this.tryResumeContext();
      this.ensureSuitePlayback(this.desiredSuite);
    }
  }

  public isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  public setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;

    if (this.ctx && this.sfxMasterGain) {
      const now = this.ctx.currentTime;
      this.sfxMasterGain.gain.cancelScheduledValues(now);
      this.sfxMasterGain.gain.setTargetAtTime(
        muted ? 0.0001 : SoundDirector.SFX_TARGET_GAIN,
        now,
        0.02,
      );
    }

    if (!muted && !this.backgroundSuspended) {
      this.tryResumeContext();
    }
  }

  public isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  public setMuted(muted: boolean): void {
    this.setBgmMuted(muted);
    this.setSfxMuted(muted);
  }

  public isMuted(): boolean {
    return this.bgmMuted && this.sfxMuted;
  }

  public setHapticsEnabled(enabled: boolean): void {
    this.haptics = enabled;
  }

  public isHapticsEnabled(): boolean {
    return this.haptics;
  }

  public setConfig(config: SoundConfig): void {
    this.haptics = config.haptics;
    const nextBgmMuted = config.bgmMuted !== undefined ? config.bgmMuted : config.muted;
    const nextSfxMuted = config.sfxMuted !== undefined ? config.sfxMuted : config.muted;
    this.setSfxMuted(nextSfxMuted);
    this.setBgmMuted(nextBgmMuted);
  }

  public setLobbyMusic(): void {
    this.desiredBgmMode = 'lobby';
    this.desiredSuite = 'lobby';
    if (this.bgmMuted || this.backgroundSuspended) return;
    this.tryResumeContext();
    this.ensureSuitePlayback('lobby');
  }

  public setBattleMusicContext(
    realmId: number,
    isBossWave: boolean,
    mode?: BattleMode,
  ): void {
    this.battleContext = { realmId, isBossWave, mode };
    const nextSuite = resolveBattleMusicSuite(realmId, isBossWave, mode);
    this.desiredBgmMode = 'battle';
    this.desiredSuite = nextSuite;
    if (this.bgmMuted || this.backgroundSuspended) return;
    this.tryResumeContext();
    this.ensureSuitePlayback(nextSuite);
  }

  public startBattleBgm(): void {
    const suite = resolveBattleMusicSuite(
      this.battleContext.realmId,
      this.battleContext.isBossWave,
      this.battleContext.mode,
    );
    this.desiredBgmMode = 'battle';
    this.desiredSuite = suite;
    if (this.bgmMuted || this.backgroundSuspended) return;
    this.tryResumeContext();
    this.ensureSuitePlayback(suite);
  }

  public stopBattleBgm(): void {
    if (this.desiredBgmMode !== 'battle') return;
    this.stopBgm();
  }

  public startBgm(mode: 'lobby' | 'battle'): void {
    if (mode === 'lobby') {
      this.setLobbyMusic();
    } else {
      this.startBattleBgm();
    }
  }

  public stopBgm(): void {
    this.desiredBgmMode = null;
    this.desiredSuite = null;
    this.stopSchedulerIntervalOnly();
    this.fadeOutActiveSuiteBus(0.28);

    if (this.ctx && this.bgmMasterGain) {
      const now = this.ctx.currentTime;
      this.bgmMasterGain.gain.cancelScheduledValues(now);
      this.bgmMasterGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
  }

  public getActiveSuite(): MusicSuiteId | null {
    return this.activeSuiteBus?.suiteId ?? this.desiredSuite;
  }

  // --------------------------------------------------------------------------
  // iOS 'interrupted' 自愈与持久前后台生命周期管理
  // --------------------------------------------------------------------------

  public setAppForegroundState(inForeground: boolean): void {
    this.backgroundSuspended = !inForeground;

    if (!inForeground) {
      this.stopSchedulerIntervalOnly();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
      return;
    }

    this.tryResumeContext();
    if (!this.bgmMuted && this.desiredBgmMode !== null && this.desiredSuite !== null) {
      this.ensureSuitePlayback(this.desiredSuite);
    }
  }

  private tryResumeContext(targetCtx: AudioContext | null = this.ctx): void {
    if (!targetCtx || this.backgroundSuspended) return;
    if (this.bgmMuted && this.sfxMuted) return;

    const stateStr = targetCtx.state as string;
    if (stateStr === 'suspended' || stateStr === 'interrupted') {
      void targetCtx
        .resume()
        .then(() => {
          this.alignSchedulerClockToContext();
          if (
            !this.backgroundSuspended &&
            !this.bgmMuted &&
            this.desiredBgmMode !== null &&
            this.desiredSuite !== null
          ) {
            this.ensureSuitePlayback(this.desiredSuite);
          }
        })
        .catch(() => {
          // 等待下一次持久 pointerdown 手势恢复
        });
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
    window.addEventListener('pageshow', () => {
      if (!document.hidden) {
        this.setAppForegroundState(true);
      }
    });
    window.addEventListener('focus', () => {
      if (!document.hidden) {
        this.setAppForegroundState(true);
      }
    });

    // 原生壳层前后台事件监听（持久绑定，非 once）
    window.addEventListener('arcane-app-visibility', (ev: Event) => {
      const detail = (ev as CustomEvent<boolean>).detail;
      this.setAppForegroundState(detail !== false);
    });

    // 持久 pointerdown 监听（绝不使用 { once: true }），确保锁屏/来电/切后台返回后任意点击瞬间恢复 iOS 'interrupted' 声道与 BGM
    window.addEventListener(
      'pointerdown',
      () => {
        if (document.visibilityState === 'hidden' || document.hidden) return;
        this.backgroundSuspended = false;
        if (this.bgmMuted && this.sfxMuted) return;
        const ctx = this.ensureContext();
        if (!ctx) return;
        this.tryResumeContext(ctx);
        this.playSilentUnlockSampleIfNeeded(ctx);
        if (!this.bgmMuted && this.desiredBgmMode !== null && this.desiredSuite !== null) {
          this.ensureSuitePlayback(this.desiredSuite);
        }
      },
      { passive: true },
    );
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const stateStr = ctx.state as string;
    if (!this.backgroundSuspended && (stateStr === 'suspended' || stateStr === 'interrupted')) {
      void ctx
        .resume()
        .then(() => {
          this.alignSchedulerClockToContext();
        })
        .catch(() => {});
    }

    this.playSilentUnlockSampleIfNeeded(ctx);

    if (!this.bgmMuted && !this.backgroundSuspended && this.desiredSuite !== null) {
      this.ensureSuitePlayback(this.desiredSuite);
    }
  }

  private playSilentUnlockSampleIfNeeded(ctx: AudioContext): void {
    if (this.hardwareUnlocked && ctx.state === 'running') return;
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
      if (ctx.state === 'running') {
        this.hardwareUnlocked = true;
      }
    } catch {
      // 忽略受限环境异常
    }
  }

  // --------------------------------------------------------------------------
  // 游戏内程序化合成音效 (SFX) — 触感震动与音频静音完全独立
  // --------------------------------------------------------------------------

  /**
   * 立体弹簧按钮按下：380Hz -> 190Hz 28ms 清脆物理下陷 "Thok" + 轻触震动
   */
  public playButtonDown(): void {
    this.triggerHapticImpact(ImpactStyle.Light, 8);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;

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
    gain.connect(this.sfxMasterGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  /**
   * 立体弹簧按钮弹起：680Hz -> 1040Hz 40ms 明亮果冻回弹 "Pop"
   */
  public playButtonUp(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;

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
    gain.connect(this.sfxMasterGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  /**
   * 法师挥杖连珠发射清脆奥术弹射声
   */
  public playBallCast(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastBallCastAtMs < 24) return;
    this.lastBallCastAtMs = nowMs;

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;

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
    gain.connect(this.sfxMasterGain);
    osc.start(now);
    osc.stop(now + 0.068);
  }

  /**
   * 2-Octave C大调五声音阶连击音效：
   * [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24] 半音 (523.25 * 2^(s/12))
   * combo >= 5 时自动叠加 -12st 低八度重鼓与 +12st 高八度风铃泛音
   */
  public playHitCombo(combo: number, isHeavy: boolean, isBlocked: boolean): void {
    const nowMs = this.nowMs();
    const minGap = isHeavy ? 12 : 22;
    if (nowMs - this.lastHitComboAtMs < minGap) return;
    this.lastHitComboAtMs = nowMs;

    if (isHeavy) {
      this.triggerHapticImpact(ImpactStyle.Medium, 14);
    } else if (isBlocked || combo >= 3) {
      this.triggerHapticImpact(ImpactStyle.Light, 6);
    }

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

    if (isBlocked) {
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
      clangGain.connect(this.sfxMasterGain);
      ring.connect(ringGain);
      ringGain.connect(this.sfxMasterGain);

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
    mainGain.connect(this.sfxMasterGain);
    mainOsc.start(now);
    mainOsc.stop(now + decaySec + 0.01);

    if (isHeavy) {
      this.triggerFilteredNoise(now, 0.032, 2400, 'bandpass', 0.14);
    }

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
      subGain.connect(this.sfxMasterGain);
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
      bellGain.connect(this.sfxMasterGain);
      bellOsc.start(now);
      bellOsc.stop(now + 0.17);
    }
  }

  /**
   * 战利品成串磁吸拉链音效：+0.5 半音微步上扬，28ms 并发节流，400ms 自动归零
   */
  public playCoinZipper(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastCoinZipperAtMs < 28) return;
    if (nowMs - this.lastCoinZipperAtMs > 400) {
      this.coinZipperSemitone = 0;
    } else {
      this.coinZipperSemitone = Math.min(20, this.coinZipperSemitone + 0.5);
    }
    this.lastCoinZipperAtMs = nowMs;

    this.triggerHapticImpact(ImpactStyle.Light, 4);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;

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
    gain.connect(this.sfxMasterGain);

    osc.start(now);
    shimmer.start(now);
    osc.stop(now + 0.09);
    shimmer.stop(now + 0.07);
  }

  /**
   * 贯穿激光魔球高频棱镜扫射音效
   */
  public playLaser(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastLaserAtMs < 45) return;
    this.lastLaserAtMs = nowMs;

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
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
    gain.connect(this.sfxMasterGain);
    osc.start(now);
    osc.stop(now + 0.155);
  }

  /**
   * 火球 / 抱弹火蝠 / 黑洞轰隆低频冲击爆炸声
   */
  public playExplosion(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastExplosionAtMs < 48) return;
    this.lastExplosionAtMs = nowMs;

    this.triggerHapticImpact(ImpactStyle.Heavy, [16, 20, 26]);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.26);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.34, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    sub.connect(subGain);
    subGain.connect(this.sfxMasterGain);
    sub.start(now);
    sub.stop(now + 0.29);

    this.triggerFilteredNoise(now, 0.25, 920, 'lowpass', 0.26, 75);
  }

  /**
   * 寒冰凝结清脆冰晶碎裂声
   */
  public playFreeze(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastFreezeAtMs < 55) return;
    this.lastFreezeAtMs = nowMs;

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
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
      if (this.sfxMasterGain) {
        gain.connect(this.sfxMasterGain);
      }
      osc.start(start);
      osc.stop(start + 0.13);
    });

    this.triggerFilteredNoise(now, 0.075, 3600, 'highpass', 0.1);
  }

  /**
   * 棋盘互动机关触发音效
   */
  public playPropTrigger(kind: BoardPropKind): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastPropTriggerAtMs < 28) return;
    this.lastPropTriggerAtMs = nowMs;

    if (kind === 'powder_keg') {
      this.playExplosion();
      return;
    }

    const isCrystalProp =
      kind === 'clone_gate' ||
      kind === 'prism_bumper' ||
      kind === 'heal_crystal' ||
      kind === 'star_mirror';
    this.triggerHapticImpact(isCrystalProp ? ImpactStyle.Light : ImpactStyle.Medium, isCrystalProp ? 6 : 10);

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

    if (isCrystalProp) {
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
        if (this.sfxMasterGain) {
          gain.connect(this.sfxMasterGain);
        }
        osc.start(start);
        osc.stop(start + 0.14);
      });
      return;
    }

    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(195, now);
    thud.frequency.exponentialRampToValueAtTime(64, now + 0.095);

    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.24, now + 0.004);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    thud.connect(thudGain);
    thudGain.connect(this.sfxMasterGain);
    thud.start(now);
    thud.stop(now + 0.11);

    this.triggerFilteredNoise(now, 0.065, 1350, 'bandpass', 0.18, 420);
  }

  /**
   * 伴飞元素魔宠自动施法清亮星铃与奥术吐息声
   */
  public playPetCast(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastPetCastAtMs < 40) return;
    this.lastPetCastAtMs = nowMs;

    this.triggerHapticImpact(ImpactStyle.Light, 8);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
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
      if (this.sfxMasterGain) {
        gain.connect(this.sfxMasterGain);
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
    this.triggerHapticNotification(NotificationType.Warning, [24, 36, 32]);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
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
      gain.connect(this.sfxMasterGain);
      osc.start(start);
      osc.stop(start + 0.195);
    }
  }

  /**
   * 法师受击沉重闷响与心跳震动
   */
  public playHeroHurt(): void {
    this.triggerHapticImpact(ImpactStyle.Heavy, [30, 20, 45]);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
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
    gain.connect(this.sfxMasterGain);
    osc.start(now);
    osc.stop(now + 0.22);

    this.triggerFilteredNoise(now, 0.11, 680, 'lowpass', 0.22);
  }

  /**
   * 胜利结算逐星旋转重锤盖章 / 首领破防重音：
   * Star 1: C5 (523.25Hz)
   * Star 2: E5 (659.25Hz)
   * Star 3: G5 + C6 (783.99Hz + 1046.5Hz) 辉煌双音和弦 + 原生成功触感通知
   */
  public playStarStamp(starIndex: 1 | 2 | 3): void {
    if (starIndex === 3) {
      this.triggerHapticNotification(NotificationType.Success, [22, 28, 36]);
    } else {
      this.triggerHapticImpact(
        starIndex === 2 ? ImpactStyle.Medium : ImpactStyle.Light,
        starIndex === 2 ? 20 : 15,
      );
    }

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(145, now);
    thud.frequency.exponentialRampToValueAtTime(46, now + 0.11);
    thudGain.gain.setValueAtTime(0.28, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thud.connect(thudGain);
    thudGain.connect(this.sfxMasterGain);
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
      if (this.sfxMasterGain) {
        gain.connect(this.sfxMasterGain);
      }
      osc.start(now);
      osc.stop(now + dur + 0.015);
    });
  }

  /**
   * 关底通关盛大凯旋铜管与水晶琶音礼赞
   */
  public playVictoryFanfare(): void {
    this.triggerHapticNotification(NotificationType.Success, [18, 30, 18, 40]);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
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
      gain.connect(this.sfxMasterGain);
      osc.start(start);
      osc.stop(start + note.d + 0.02);
    }
  }

  /**
   * 战败沉稳低音下行终止式（克制不刺耳）
   */
  public playDefeatCadence(): void {
    this.triggerHapticNotification(NotificationType.Error, [35, 45, 60]);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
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
      gain.connect(this.sfxMasterGain);
      osc.start(start);
      osc.stop(start + note.d + 0.02);
    }
  }

  /**
   * 星界祈愿星盘高速旋转上升泛音
   */
  public playSummonSpin(tier: 'blue' | 'gold' | 'rainbow'): void {
    if (tier === 'rainbow') {
      this.triggerHapticImpact(ImpactStyle.Heavy, [20, 22, 28, 18, 46]);
    } else if (tier === 'gold') {
      this.triggerHapticImpact(ImpactStyle.Medium, [14, 18, 26]);
    } else {
      this.triggerHapticImpact(ImpactStyle.Light, 10);
    }

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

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
    coreGain.connect(this.sfxMasterGain);
    coreOsc.start(now);
    coreHarm.start(now);
    coreOsc.stop(now + 0.66);
    coreHarm.stop(now + 0.66);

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
      if (this.sfxMasterGain) {
        gain.connect(this.sfxMasterGain);
      }
      osc.start(start);
      osc.stop(start + 0.14);
    });

    if (tier === 'gold') {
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
        if (this.sfxMasterGain) {
          gain.connect(this.sfxMasterGain);
        }
        osc.start(start);
        osc.stop(start + 0.44);
      });
      this.triggerFilteredNoise(now + 0.32, 0.22, 3200, 'highpass', 0.08);
    } else if (tier === 'rainbow') {
      const thunderSub = ctx.createOscillator();
      const thunderGain = ctx.createGain();
      thunderSub.type = 'sine';
      thunderSub.frequency.setValueAtTime(112, now);
      thunderSub.frequency.exponentialRampToValueAtTime(34, now + 0.56);

      thunderGain.gain.setValueAtTime(0.001, now);
      thunderGain.gain.linearRampToValueAtTime(0.32, now + 0.015);
      thunderGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

      thunderSub.connect(thunderGain);
      thunderGain.connect(this.sfxMasterGain);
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
        if (this.sfxMasterGain) {
          gain.connect(this.sfxMasterGain);
        }
        osc.start(start);
        osc.stop(start + 0.64);
      });
    }
  }

  /**
   * 银卡刺啦变金卡惊喜反转音效
   */
  public playSparkFlip(): void {
    this.triggerHapticNotification(NotificationType.Success, [16, 16, 14, 24, 42]);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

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
    zapGain.connect(this.sfxMasterGain);
    zap.start(now);
    zap.stop(now + 0.16);

    const bloomStart = now + 0.145;
    const impact = ctx.createOscillator();
    const impactGain = ctx.createGain();
    impact.type = 'sine';
    impact.frequency.setValueAtTime(155, bloomStart);
    impact.frequency.exponentialRampToValueAtTime(46, bloomStart + 0.18);
    impactGain.gain.setValueAtTime(0.26, bloomStart);
    impactGain.gain.exponentialRampToValueAtTime(0.001, bloomStart + 0.2);
    impact.connect(impactGain);
    impactGain.connect(this.sfxMasterGain);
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
      if (this.sfxMasterGain) {
        gain.connect(this.sfxMasterGain);
      }
      osc.start(start);
      osc.stop(start + 0.54);
    });
  }

  /**
   * 秘术法师专属奥义超载解放音效
   */
  public playMageUltimate(): void {
    this.triggerHapticImpact(ImpactStyle.Heavy, [28, 20, 36, 22, 56]);
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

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
    subGain.connect(this.sfxMasterGain);
    subCharge.start(now);
    subCharge.stop(now + 0.75);

    this.triggerFilteredNoise(now, 0.25, 420, 'lowpass', 0.2, 1250);
    this.triggerFilteredNoise(now + 0.25, 0.42, 2600, 'bandpass', 0.18, 920);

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
      gain.connect(this.sfxMasterGain);
      oscA.start(start);
      oscB.start(start);
      oscA.stop(start + v.d + 0.02);
      oscB.stop(start + v.d + 0.02);
    }
  }

  /**
   * 三大元素连携反应专属音效
   */
  public playElementalReaction(kind: ElementalReactionKind): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastReactionAtMs < 38) return;
    this.lastReactionAtMs = nowMs;

    if (kind === 'melt') {
      this.triggerHapticImpact(ImpactStyle.Heavy, [14, 18, 24]);
    } else if (kind === 'superconduct') {
      this.triggerHapticImpact(ImpactStyle.Medium, [12, 14, 20]);
    } else {
      this.triggerHapticImpact(ImpactStyle.Medium, [10, 16, 14]);
    }

    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxMasterGain) return;
    const now = ctx.currentTime;

    if (kind === 'melt') {
      const boom = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(170, now);
      boom.frequency.exponentialRampToValueAtTime(42, now + 0.21);
      boomGain.gain.setValueAtTime(0.001, now);
      boomGain.gain.linearRampToValueAtTime(0.3, now + 0.006);
      boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      boom.connect(boomGain);
      boomGain.connect(this.sfxMasterGain);
      boom.start(now);
      boom.stop(now + 0.24);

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
      pingGain.connect(this.sfxMasterGain);
      ping.start(now);
      ping.stop(now + 0.15);
      return;
    }

    if (kind === 'superconduct') {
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
      arcGain.connect(this.sfxMasterGain);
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
        if (this.sfxMasterGain) {
          gain.connect(this.sfxMasterGain);
        }
        osc.start(start);
        osc.stop(start + 0.12);
      });
      this.triggerFilteredNoise(now + 0.01, 0.09, 3800, 'highpass', 0.15);
      return;
    }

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
      nGain.connect(this.sfxMasterGain);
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
      if (this.sfxMasterGain) {
        gain.connect(this.sfxMasterGain);
      }
      osc.start(now + idx * 0.02);
      osc.stop(now + 0.26);
    });
  }

  // --------------------------------------------------------------------------
  // 原生 @capacitor/haptics 45ms 节流触感引擎（与音频静音彻底解耦）
  // --------------------------------------------------------------------------

  private triggerHapticImpact(style: ImpactStyle, webFallbackPattern: number | number[]): void {
    // 严格解耦：只要 hapticsEnabled 为 true 且处于前台即触发震动，不受 bgmMuted / sfxMuted 影响！
    if (!this.haptics || this.backgroundSuspended) return;

    const nowMs = this.nowMs();
    if (nowMs - this.lastHapticAtMs < SoundDirector.HAPTIC_THROTTLE_MS) return;
    this.lastHapticAtMs = nowMs;

    if (this.isNativePlatformSafe()) {
      void Haptics.impact({ style }).catch(() => {
        this.vibrateWebFallback(webFallbackPattern);
      });
      return;
    }

    this.vibrateWebFallback(webFallbackPattern);
  }

  private triggerHapticNotification(
    type: NotificationType,
    webFallbackPattern: number | number[],
  ): void {
    if (!this.haptics || this.backgroundSuspended) return;

    const nowMs = this.nowMs();
    if (nowMs - this.lastHapticAtMs < SoundDirector.HAPTIC_THROTTLE_MS) return;
    this.lastHapticAtMs = nowMs;

    if (this.isNativePlatformSafe()) {
      void Haptics.notification({ type }).catch(() => {
        this.vibrateWebFallback(webFallbackPattern);
      });
      return;
    }

    this.vibrateWebFallback(webFallbackPattern);
  }

  private isNativePlatformSafe(): boolean {
    try {
      return typeof Capacitor?.isNativePlatform === 'function' && Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  }

  private vibrateWebFallback(pattern: number | number[]): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // 忽略桌面端或受限 WebView 限制
      }
    }
  }

  private nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  // --------------------------------------------------------------------------
  // WebAudio 核心图谱构建与 80ms / 0.18s 前瞻 BGM 组曲调度器
  // --------------------------------------------------------------------------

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

      const sfxMaster = ctx.createGain();
      sfxMaster.gain.setValueAtTime(
        this.sfxMuted ? 0.0001 : SoundDirector.SFX_TARGET_GAIN,
        ctx.currentTime,
      );

      const bgmMaster = ctx.createGain();
      bgmMaster.gain.setValueAtTime(
        this.bgmMuted ? 0.0001 : SoundDirector.BGM_TARGET_GAIN,
        ctx.currentTime,
      );

      sfxMaster.connect(compressor);
      bgmMaster.connect(compressor);
      compressor.connect(ctx.destination);

      ctx.addEventListener?.('statechange', () => {
        if (ctx.state === 'running') {
          this.alignSchedulerClockToContext();
        }
      });

      this.ctx = ctx;
      this.sfxMasterGain = sfxMaster;
      this.bgmMasterGain = bgmMaster;
      this.noiseBuffer = this.buildNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private getReadySfxContext(): AudioContext | null {
    if (this.sfxMuted || this.backgroundSuspended) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    this.tryResumeContext(ctx);
    return ctx;
  }

  private alignSchedulerClockToContext(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.bgmNextStepTime < now + 0.02 || this.bgmNextStepTime > now + 0.6) {
      this.bgmNextStepTime = now + 0.035;
    }
  }

  private ensureSuitePlayback(suiteId: MusicSuiteId): void {
    if (typeof window === 'undefined') return;
    // On the web the persistent pointer handler starts the selected suite on first interaction.
    if (!this.ctx && window.navigator?.userActivation?.hasBeenActive === false && !this.isNativePlatformSafe()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmMasterGain) return;

    const now = ctx.currentTime;
    this.bgmMasterGain.gain.cancelScheduledValues(now);
    this.bgmMasterGain.gain.setTargetAtTime(
      this.bgmMuted ? 0.0001 : SoundDirector.BGM_TARGET_GAIN,
      now,
      0.08,
    );

    if (!this.activeSuiteBus || this.activeSuiteBus.suiteId !== suiteId) {
      this.crossfadeToSuiteBus(ctx, suiteId);
    }

    if (this.bgmSchedulerId === null) {
      this.alignSchedulerClockToContext();
      this.bgmSchedulerId = setInterval(() => {
        this.runBgmLookaheadTick();
      }, SoundDirector.SCHEDULER_INTERVAL_MS);
      this.runBgmLookaheadTick();
    }
  }

  private crossfadeToSuiteBus(ctx: AudioContext, nextSuiteId: MusicSuiteId): void {
    if (!this.bgmMasterGain) return;
    this.fadeOutActiveSuiteBus(0.45);

    const blueprint = SUITE_BLUEPRINTS[nextSuiteId];
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(blueprint.busCutoffHz, now);
    filter.Q.setValueAtTime(0.65, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1.0, now + 0.55);

    filter.connect(gain);
    gain.connect(this.bgmMasterGain);

    this.activeSuiteBus = { suiteId: nextSuiteId, gain, filter };
    this.bgmCurrentStep = 0;
    this.bgmNextStepTime = now + 0.035;
  }

  private fadeOutActiveSuiteBus(fadeSec: number): void {
    const prevBus = this.activeSuiteBus;
    this.activeSuiteBus = null;
    if (!prevBus || !this.ctx) return;

    const now = this.ctx.currentTime;
    try {
      const currentVal = Math.max(0.0002, prevBus.gain.gain.value);
      prevBus.gain.gain.cancelScheduledValues(now);
      prevBus.gain.gain.setValueAtTime(currentVal, now);
      prevBus.gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      if (typeof window !== 'undefined') {
        window.setTimeout(
          () => {
            try {
              prevBus.filter.disconnect();
              prevBus.gain.disconnect();
            } catch {
              // ignore
            }
          },
          Math.ceil((fadeSec + 0.12) * 1000),
        );
      }
    } catch {
      // ignore
    }
  }

  private stopSchedulerIntervalOnly(): void {
    if (this.bgmSchedulerId !== null) {
      clearInterval(this.bgmSchedulerId);
      this.bgmSchedulerId = null;
    }
  }

  /**
   * 80ms 检查间隔，向未来 0.18s 窗口内精确排程音符到 ctx.currentTime
   */
  private runBgmLookaheadTick(): void {
    if (
      this.bgmMuted ||
      this.backgroundSuspended ||
      !this.desiredSuite ||
      !this.ctx ||
      !this.activeSuiteBus
    ) {
      return;
    }

    if (this.ctx.state !== 'running') {
      return;
    }

    const ctx = this.ctx;
    const bus = this.activeSuiteBus;
    const suite = SUITE_BLUEPRINTS[bus.suiteId];
    const stepDurSec = 60 / suite.bpm / 4; // 16th-note duration

    if (this.bgmNextStepTime < ctx.currentTime - 0.08) {
      this.bgmNextStepTime = ctx.currentTime + 0.02;
    }

    const horizon = ctx.currentTime + SoundDirector.SCHEDULE_AHEAD_SEC;
    while (this.bgmNextStepTime < horizon) {
      this.scheduleSuiteStep(ctx, bus.filter, suite, this.bgmCurrentStep, this.bgmNextStepTime, stepDurSec);
      this.bgmNextStepTime += stepDurSec;
      this.bgmCurrentStep = (this.bgmCurrentStep + 1) % SoundDirector.TOTAL_STEPS;
    }
  }

  private scheduleSuiteStep(
    ctx: AudioContext,
    dest: AudioNode,
    suite: MusicSuiteBlueprint,
    globalStep: number,
    when: number,
    stepDurSec: number,
  ): void {
    const barIdx = Math.floor(globalStep / SoundDirector.STEPS_PER_BAR) % SoundDirector.TOTAL_BARS;
    const stepInBar = globalStep % SoundDirector.STEPS_PER_BAR;
    const chord = suite.barChords[barIdx] ?? [0, 4, 7, 11];
    const bassSemi = suite.barBassSemis[barIdx] ?? 0;

    // 1) 每小节起始铺设温暖低通滤波多声部 Pad 和弦（平滑呼吸包络）
    if (stepInBar === 0) {
      this.schedulePadChord(ctx, dest, suite, chord, when, stepDurSec * 16.4);
    }

    // 2) 表现力低音贝斯声部
    const bassVelRaw = suite.bassStepPattern[stepInBar] ?? 0;
    if (bassVelRaw !== 0) {
      const isLeap = bassVelRaw < 0;
      const leapSemis = suite.bassStyle === 'boss_ostinato' ? 12 : 7;
      const bassMidi = suite.rootMidi - 24 + bassSemi + (isLeap ? leapSemis : 0);
      this.scheduleBassNote(ctx, dest, suite.bassStyle, midiToHz(bassMidi), when, stepDurSec, Math.abs(bassVelRaw));
    }

    // 3) 柔和秘境律动脉冲（风铃沙锤 / 地牢低鼓 / 冰滴 / 手鼓 / 发条擒纵滴答 / 定音战鼓）
    this.schedulePulseLayer(ctx, dest, suite.pulseStyle, stepInBar, barIdx, when);

    // 4) 分解和弦织体 (竖琴 / 水晶钟 / 冰风铃 / 马林巴 / 八音盒 / 战斗琶音)
    const arpToneIdx = suite.arpStepPattern[stepInBar] ?? -1;
    if (arpToneIdx >= 0 && chord.length > 0) {
      const octaveShift = Math.floor(arpToneIdx / chord.length) * 12;
      const chordDegree = chord[arpToneIdx % chord.length] ?? 0;
      const arpMidi = suite.rootMidi + chordDegree + octaveShift;
      this.scheduleArpNote(ctx, dest, suite.arpStyle, midiToHz(arpMidi), when, stepDurSec);
    }

    // 5) 16 小节主题旋律声部（含留白呼吸，长时游玩不疲劳）
    const barMelody = suite.barMelodies[barIdx];
    if (barMelody) {
      for (const note of barMelody) {
        if (note.step === stepInBar) {
          const leadHz = midiToHz(suite.rootMidi + note.semi);
          this.scheduleLeadNote(
            ctx,
            dest,
            suite.leadStyle,
            leadHz,
            when,
            Math.max(0.14, note.durSteps * stepDurSec),
            note.vel,
          );
        }
      }
    }
  }

  private schedulePadChord(
    ctx: AudioContext,
    dest: AudioNode,
    suite: MusicSuiteBlueprint,
    chordSemis: readonly number[],
    when: number,
    durSec: number,
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(0.8, when);
    filter.frequency.setValueAtTime(suite.padCutoffLowHz, when);
    filter.frequency.exponentialRampToValueAtTime(suite.padCutoffHighHz, when + durSec * 0.45);
    filter.frequency.exponentialRampToValueAtTime(suite.padCutoffLowHz, when + durSec);

    const chordGain = ctx.createGain();
    const attackSec = suite.id === 'frost_ocean' ? 0.48 : 0.26;
    chordGain.gain.setValueAtTime(0.0001, when);
    chordGain.gain.linearRampToValueAtTime(suite.padGain, when + attackSec);
    chordGain.gain.setValueAtTime(suite.padGain * 0.92, when + durSec * 0.72);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, when + durSec);

    filter.connect(chordGain);
    chordGain.connect(dest);

    const voiceAmp = 1 / Math.max(3, chordSemis.length);
    for (let i = 0; i < chordSemis.length; i++) {
      const semi = chordSemis[i] ?? 0;
      const freq = midiToHz(suite.rootMidi - 12 + semi);

      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const vGain = ctx.createGain();

      oscA.type = suite.padWave;
      oscA.frequency.setValueAtTime(freq, when);
      oscA.detune.setValueAtTime(i % 2 === 0 ? -4.5 : 4.5, when);

      oscB.type = 'sine';
      oscB.frequency.setValueAtTime(freq * 2, when);
      oscB.detune.setValueAtTime(i % 2 === 0 ? 3.5 : -3.5, when);

      vGain.gain.setValueAtTime(voiceAmp, when);
      const subMix = ctx.createGain();
      subMix.gain.setValueAtTime(voiceAmp * 0.28, when);

      oscA.connect(vGain);
      vGain.connect(filter);
      oscB.connect(subMix);
      subMix.connect(filter);

      oscA.start(when);
      oscB.start(when);
      oscA.stop(when + durSec + 0.03);
      oscB.stop(when + durSec + 0.03);
    }
  }

  private scheduleBassNote(
    ctx: AudioContext,
    dest: AudioNode,
    style: MusicSuiteBlueprint['bassStyle'],
    freq: number,
    when: number,
    stepDurSec: number,
    vel: number,
  ): void {
    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    filter.type = 'lowpass';

    let durSec = stepDurSec * 2.4;
    let peak = 0.22 * vel;

    switch (style) {
      case 'warm_pedal':
        osc.type = 'triangle';
        subOsc.type = 'sine';
        durSec = stepDurSec * 5.8;
        peak = 0.21 * vel;
        filter.frequency.setValueAtTime(360, when);
        break;
      case 'dorian_pizz':
        osc.type = 'sawtooth';
        subOsc.type = 'triangle';
        durSec = stepDurSec * 1.9;
        peak = 0.2 * vel;
        filter.frequency.setValueAtTime(720, when);
        filter.frequency.exponentialRampToValueAtTime(190, when + durSec);
        break;
      case 'ocean_sub':
        osc.type = 'sine';
        subOsc.type = 'triangle';
        durSec = stepDurSec * 6.8;
        peak = 0.23 * vel;
        filter.frequency.setValueAtTime(290, when);
        break;
      case 'hijaz_drive':
        osc.type = 'sawtooth';
        subOsc.type = 'sine';
        durSec = stepDurSec * 2.2;
        peak = 0.22 * vel;
        filter.frequency.setValueAtTime(840, when);
        filter.frequency.exponentialRampToValueAtTime(220, when + durSec);
        break;
      case 'wood_pluck':
        osc.type = 'triangle';
        subOsc.type = 'sine';
        durSec = stepDurSec * 3.1;
        peak = 0.2 * vel;
        filter.frequency.setValueAtTime(560, when);
        filter.frequency.exponentialRampToValueAtTime(210, when + durSec);
        break;
      case 'boss_ostinato':
        osc.type = 'sawtooth';
        subOsc.type = 'sine';
        durSec = stepDurSec * 1.85;
        peak = 0.25 * vel;
        filter.frequency.setValueAtTime(980, when);
        filter.frequency.exponentialRampToValueAtTime(250, when + durSec);
        break;
    }

    osc.frequency.setValueAtTime(freq, when);
    subOsc.frequency.setValueAtTime(freq, when);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.55, when);

    const attack = style === 'ocean_sub' ? 0.045 : 0.012;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peak, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + durSec);

    osc.connect(filter);
    subOsc.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(when);
    subOsc.start(when);
    osc.stop(when + durSec + 0.02);
    subOsc.stop(when + durSec + 0.02);
  }

  private scheduleArpNote(
    ctx: AudioContext,
    dest: AudioNode,
    style: MusicSuiteBlueprint['arpStyle'],
    freq: number,
    when: number,
    stepDurSec: number,
  ): void {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    const gain = ctx.createGain();

    let durSec = stepDurSec * 2.2;
    let peak = 0.085;
    let overtoneRatio = 2.0;
    let overtoneMix = 0.22;

    switch (style) {
      case 'celesta_harp':
        osc.type = 'sine';
        overtone.type = 'triangle';
        durSec = stepDurSec * 2.8;
        peak = 0.085;
        overtoneRatio = 2.0;
        overtoneMix = 0.24;
        break;
      case 'crystal_bell':
        osc.type = 'sine';
        overtone.type = 'sine';
        durSec = stepDurSec * 2.6;
        peak = 0.078;
        overtoneRatio = 2.76;
        overtoneMix = 0.18;
        break;
      case 'ice_chime':
        osc.type = 'sine';
        overtone.type = 'sine';
        durSec = stepDurSec * 3.1;
        peak = 0.08;
        overtoneRatio = 3.0;
        overtoneMix = 0.2;
        break;
      case 'marimba':
        osc.type = 'sine';
        overtone.type = 'triangle';
        durSec = stepDurSec * 1.5;
        peak = 0.095;
        overtoneRatio = 4.0;
        overtoneMix = 0.16;
        break;
      case 'music_box':
        osc.type = 'sine';
        overtone.type = 'sine';
        durSec = stepDurSec * 2.3;
        peak = 0.082;
        overtoneRatio = 2.0;
        overtoneMix = 0.26;
        break;
      case 'heroic_arp':
        osc.type = 'triangle';
        overtone.type = 'sine';
        durSec = stepDurSec * 1.65;
        peak = 0.092;
        overtoneRatio = 2.0;
        overtoneMix = 0.2;
        break;
    }

    osc.frequency.setValueAtTime(freq, when);
    overtone.frequency.setValueAtTime(freq * overtoneRatio, when);
    overtoneGain.gain.setValueAtTime(overtoneMix, when);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, when + durSec * 0.55);

    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peak, when + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + durSec);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(dest);

    osc.start(when);
    overtone.start(when);
    osc.stop(when + durSec + 0.02);
    overtone.stop(when + durSec + 0.02);
  }

  private scheduleLeadNote(
    ctx: AudioContext,
    dest: AudioNode,
    style: MusicSuiteBlueprint['leadStyle'],
    freq: number,
    when: number,
    durSec: number,
    vel: number,
  ): void {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    filter.type = 'lowpass';
    let attackSec = 0.028;
    let peak = 0.145 * vel;
    let harmonicRatio = 2.0;
    let oscBMix = 0.25;

    switch (style) {
      case 'lydian_flute':
        oscA.type = 'sine';
        oscB.type = 'triangle';
        filter.frequency.setValueAtTime(1950, when);
        attackSec = 0.045;
        peak = 0.145 * vel;
        harmonicRatio = 2.0;
        oscBMix = 0.22;
        break;
      case 'mystic_bell':
        oscA.type = 'triangle';
        oscB.type = 'sine';
        filter.frequency.setValueAtTime(2400, when);
        attackSec = 0.01;
        peak = 0.14 * vel;
        harmonicRatio = 2.0;
        oscBMix = 0.3;
        break;
      case 'glass_chime':
        oscA.type = 'sine';
        oscB.type = 'sine';
        filter.frequency.setValueAtTime(2900, when);
        attackSec = 0.012;
        peak = 0.14 * vel;
        harmonicRatio = 3.0;
        oscBMix = 0.18;
        break;
      case 'desert_brass':
        oscA.type = 'sawtooth';
        oscB.type = 'triangle';
        filter.frequency.setValueAtTime(780, when);
        filter.frequency.exponentialRampToValueAtTime(1550, when + Math.min(0.14, durSec * 0.45));
        filter.frequency.exponentialRampToValueAtTime(920, when + durSec);
        attackSec = 0.038;
        peak = 0.145 * vel;
        harmonicRatio = 1.003;
        oscBMix = 0.45;
        break;
      case 'wood_flute':
        oscA.type = 'triangle';
        oscB.type = 'sine';
        filter.frequency.setValueAtTime(1750, when);
        attackSec = 0.035;
        peak = 0.145 * vel;
        harmonicRatio = 2.0;
        oscBMix = 0.24;
        break;
      case 'heroic_lead':
        oscA.type = 'sawtooth';
        oscB.type = 'triangle';
        filter.frequency.setValueAtTime(1150, when);
        filter.frequency.exponentialRampToValueAtTime(2100, when + Math.min(0.12, durSec * 0.4));
        filter.frequency.exponentialRampToValueAtTime(1250, when + durSec);
        attackSec = 0.02;
        peak = 0.16 * vel;
        harmonicRatio = 1.005;
        oscBMix = 0.55;
        break;
    }

    oscA.frequency.setValueAtTime(freq * 0.996, when);
    oscA.frequency.exponentialRampToValueAtTime(freq, when + 0.025);
    oscB.frequency.setValueAtTime(freq * harmonicRatio, when);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(oscBMix, when);

    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peak, when + attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + durSec);

    oscA.connect(filter);
    oscB.connect(bGain);
    bGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    oscA.start(when);
    oscB.start(when);
    oscA.stop(when + durSec + 0.025);
    oscB.stop(when + durSec + 0.025);

    // 为神秘水晶钟与冰晶旋律附加柔和空间回声尾音
    if ((style === 'mystic_bell' || style === 'glass_chime') && durSec >= 0.35) {
      const echoStart = when + 0.24;
      const echoOsc = ctx.createOscillator();
      const echoGain = ctx.createGain();
      echoOsc.type = 'sine';
      echoOsc.frequency.setValueAtTime(freq, echoStart);
      echoGain.gain.setValueAtTime(0.0001, echoStart);
      echoGain.gain.linearRampToValueAtTime(peak * 0.26, echoStart + 0.012);
      echoGain.gain.exponentialRampToValueAtTime(0.0001, echoStart + 0.34);
      echoOsc.connect(echoGain);
      echoGain.connect(dest);
      echoOsc.start(echoStart);
      echoOsc.stop(echoStart + 0.36);
    }
  }

  private schedulePulseLayer(
    ctx: AudioContext,
    dest: AudioNode,
    style: MusicSuiteBlueprint['pulseStyle'],
    stepInBar: number,
    barIdx: number,
    when: number,
  ): void {
    switch (style) {
      case 'air_shaker': {
        if (stepInBar === 4 || stepInBar === 12) {
          this.scheduleBgmNoiseBurst(ctx, dest, when, 0.045, 4200, 'highpass', 0.024);
        }
        break;
      }
      case 'dungeon_tom': {
        if (stepInBar === 0 || (stepInBar === 10 && barIdx % 2 === 1)) {
          this.scheduleBgmDrumTone(ctx, dest, when, 88, 42, 0.16, 0.11);
        } else if (stepInBar === 12) {
          this.scheduleBgmNoiseBurst(ctx, dest, when, 0.032, 1850, 'bandpass', 0.035);
        }
        break;
      }
      case 'water_drop': {
        if (stepInBar === 6 || (stepInBar === 14 && barIdx % 2 === 0)) {
          const drop = ctx.createOscillator();
          const g = ctx.createGain();
          drop.type = 'sine';
          drop.frequency.setValueAtTime(920, when);
          drop.frequency.exponentialRampToValueAtTime(1480, when + 0.055);
          g.gain.setValueAtTime(0.0001, when);
          g.gain.linearRampToValueAtTime(0.038, when + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, when + 0.065);
          drop.connect(g);
          g.connect(dest);
          drop.start(when);
          drop.stop(when + 0.07);
        }
        break;
      }
      case 'frame_drum': {
        if (stepInBar === 0 || stepInBar === 6) {
          this.scheduleBgmDrumTone(ctx, dest, when, 108, 52, 0.14, 0.13);
        } else if (stepInBar === 3 || stepInBar === 8 || stepInBar === 12) {
          this.scheduleBgmNoiseBurst(ctx, dest, when, 0.04, 1750, 'bandpass', 0.05);
        }
        break;
      }
      case 'clockwork_tick': {
        // 精致发条擒纵交替滴答脉冲 (Tick-Tock)
        if (stepInBar % 2 === 0) {
          const isDownTick = stepInBar % 4 === 0;
          const tick = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const g = ctx.createGain();
          tick.type = 'triangle';
          tick.frequency.setValueAtTime(isDownTick ? 1860 : 1420, when);
          tick.frequency.exponentialRampToValueAtTime(isDownTick ? 920 : 740, when + 0.022);
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(isDownTick ? 2100 : 1600, when);
          filter.Q.setValueAtTime(2.6, when);
          g.gain.setValueAtTime(0.0001, when);
          g.gain.linearRampToValueAtTime(isDownTick ? 0.046 : 0.03, when + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, when + 0.026);
          tick.connect(filter);
          filter.connect(g);
          g.connect(dest);
          tick.start(when);
          tick.stop(when + 0.03);
        }
        break;
      }
      case 'war_timpani': {
        if (stepInBar === 0 || stepInBar === 8 || (stepInBar === 14 && barIdx % 2 === 1)) {
          this.scheduleBgmDrumTone(ctx, dest, when, 124, 44, 0.18, stepInBar === 0 ? 0.16 : 0.12);
        } else if (stepInBar === 4 || stepInBar === 12) {
          this.scheduleBgmNoiseBurst(ctx, dest, when, 0.055, 2200, 'bandpass', 0.06);
        }
        break;
      }
    }
  }

  private scheduleBgmDrumTone(
    ctx: AudioContext,
    dest: AudioNode,
    when: number,
    startHz: number,
    endHz: number,
    durSec: number,
    peak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, when);
    osc.frequency.exponentialRampToValueAtTime(endHz, when + durSec);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peak, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + durSec);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(when);
    osc.stop(when + durSec + 0.015);
  }

  private scheduleBgmNoiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    when: number,
    durSec: number,
    cutoffHz: number,
    filterType: BiquadFilterType,
    peak: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(cutoffHz, when);
    filter.Q.setValueAtTime(1.8, when);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peak, when + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + durSec);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(when);
    src.stop(when + durSec + 0.01);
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
    if (!this.ctx || !this.sfxMasterGain || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startCutoffHz, startTime);
    if (endCutoffHz !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(30, endCutoffHz),
        startTime + durationSec,
      );
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxMasterGain);
    src.start(startTime);
    src.stop(startTime + durationSec + 0.01);
  }
}

export const soundDirector = new SoundDirector();
