import { ControlAction, ControlBindings, PlayerKeyBindings, StoredStats } from './types';

const STORAGE_KEY = 'mahalle_savasi_stats_v1';
const BINDINGS_KEY = 'mahalle_savasi_controls_v1';

const DEFAULT_STATS: StoredStats = {
  highScore: 0,
  arcadeWins: 0,
  bestCombo: 0,
  muted: false,
  musicEnabled: true,
  scanlines: true,
  immortalMode: false,
};

export const DEFAULT_BINDINGS: ControlBindings = {
  p1: {
    left: 'KeyA',
    right: 'KeyD',
    up: 'KeyW',
    down: 'KeyS',
    punch: 'KeyG',
    kick: 'KeyH',
    special: 'KeyY',
    super: 'KeyU',
  },
  p2: {
    left: 'ArrowLeft',
    right: 'ArrowRight',
    up: 'ArrowUp',
    down: 'ArrowDown',
    punch: 'Digit1',
    kick: 'Digit2',
    special: 'Digit3',
    super: 'Digit0',
  },
};

export const CONTROL_ACTION_LABELS: Array<{ key: ControlAction; label: string }> = [
  { key: 'left', label: 'Sola Git' },
  { key: 'right', label: 'Sağa Git' },
  { key: 'up', label: 'Zıpla' },
  { key: 'down', label: 'Eğil' },
  { key: 'punch', label: 'Yumruk' },
  { key: 'kick', label: 'Tekme' },
  { key: 'special', label: 'Özel Hareket' },
  { key: 'super', label: 'Süper (Gaz)' },
];

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `N${code.slice(6)}`;
  switch (code) {
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'Space':
      return 'Boşluk';
    case 'ShiftLeft':
      return 'Sol Shift';
    case 'ShiftRight':
      return 'Sağ Shift';
    case 'ControlLeft':
      return 'Sol Ctrl';
    case 'ControlRight':
      return 'Sağ Ctrl';
    case 'AltLeft':
      return 'Sol Alt';
    case 'AltRight':
      return 'Sağ Alt';
    case 'Enter':
      return 'Enter';
    case 'Backspace':
      return 'Sil';
    case 'Tab':
      return 'Tab';
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return "'";
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    default:
      return code;
  }
}

export function loadStoredStats(): StoredStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_STATS };
    }
    const parsed = JSON.parse(raw) as Partial<StoredStats>;
    return {
      highScore: typeof parsed.highScore === 'number' ? parsed.highScore : 0,
      arcadeWins: typeof parsed.arcadeWins === 'number' ? parsed.arcadeWins : 0,
      bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : true,
      scanlines: typeof parsed.scanlines === 'boolean' ? parsed.scanlines : true,
      immortalMode: typeof parsed.immortalMode === 'boolean' ? parsed.immortalMode : false,
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function saveStoredStats(stats: StoredStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

function mergePlayerBindings(
  base: PlayerKeyBindings,
  incoming?: Partial<PlayerKeyBindings>,
): PlayerKeyBindings {
  if (!incoming) return { ...base };
  return {
    left: typeof incoming.left === 'string' ? incoming.left : base.left,
    right: typeof incoming.right === 'string' ? incoming.right : base.right,
    up: typeof incoming.up === 'string' ? incoming.up : base.up,
    down: typeof incoming.down === 'string' ? incoming.down : base.down,
    punch: typeof incoming.punch === 'string' ? incoming.punch : base.punch,
    kick: typeof incoming.kick === 'string' ? incoming.kick : base.kick,
    special: typeof incoming.special === 'string' ? incoming.special : base.special,
    super: typeof incoming.super === 'string' ? incoming.super : base.super,
  };
}

export function loadStoredBindings(): ControlBindings {
  try {
    const raw = window.localStorage.getItem(BINDINGS_KEY);
    if (!raw) {
      return {
        p1: { ...DEFAULT_BINDINGS.p1 },
        p2: { ...DEFAULT_BINDINGS.p2 },
      };
    }
    const parsed = JSON.parse(raw) as Partial<ControlBindings>;
    return {
      p1: mergePlayerBindings(DEFAULT_BINDINGS.p1, parsed.p1),
      p2: mergePlayerBindings(DEFAULT_BINDINGS.p2, parsed.p2),
    };
  } catch {
    return {
      p1: { ...DEFAULT_BINDINGS.p1 },
      p2: { ...DEFAULT_BINDINGS.p2 },
    };
  }
}

export function saveStoredBindings(bindings: ControlBindings): void {
  try {
    window.localStorage.setItem(BINDINGS_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}
