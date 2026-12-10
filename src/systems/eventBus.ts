import { GameLoopState, TimeOfDayPhase } from '../config/gameConfig';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface GameEventMap {
  noise: {
    position: Vec3Like;
    radius: number;
    source: string;
    indoor: boolean;
  };
  pickup: {
    itemId: string;
    houseId?: string;
    count?: number;
    totalForHouse?: number;
  };
  interact: {
    id: string;
    label: string;
    position: Vec3Like;
  };
  caught: {
    creatureId: string;
    position: Vec3Like;
    day?: number;
    lostParts?: number;
  };
  timeChange: {
    phase: TimeOfDayPhase;
    gameState?: GameLoopState;
    day?: number;
    remainingSec?: number;
  };
  cutscene: {
    id: string;
    state: 'start' | 'end';
  };
}

export type GameEventName = keyof GameEventMap;
type Listener<K extends GameEventName> = (payload: GameEventMap[K]) => void;

/**
 * Typed lightweight pub/sub event bus for decoupled gameplay systems:
 * noise, pickup, interact, caught, timeChange, cutscene.
 */
class GameEventBus {
  private readonly listeners = new Map<GameEventName, Set<Listener<GameEventName>>>();

  public on<K extends GameEventName>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = fn as Listener<GameEventName>;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  public emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.warn(`[EventBus:${event}] listener error:`, err);
      }
    });
  }

  public clear(): void {
    this.listeners.clear();
  }
}

export const gameEventBus = new GameEventBus();
