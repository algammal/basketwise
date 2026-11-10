import { useCallback, useMemo, useRef } from 'react';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

const POOL_SIZE = 4;
const TICK_VOLUME = 0.5;

/**
 * Plays the circular-nav wheel's click sound — a short synthesized "tick"
 * (assets/sounds/wheel-tick.wav), styled after the classic iPod click
 * wheel's audio feedback. Uses a small round-robin pool of players instead
 * of one shared player: a single player replaying rapidly (fast scrolling
 * can cross several segments a second) risks each new play() cutting off
 * or racing the previous one's seek; cycling through a few instances means
 * each tick gets its own player regardless of whether an earlier one is
 * still finishing.
 */
export function useWheelTickSound() {
  const players = useMemo<AudioPlayer[]>(
    () => Array.from({ length: POOL_SIZE }, () => createAudioPlayer(require('../../assets/sounds/wheel-tick.wav'))),
    [],
  );
  const poolIndex = useRef(0);

  const playTick = useCallback(() => {
    const player = players[poolIndex.current];
    poolIndex.current = (poolIndex.current + 1) % players.length;
    player.volume = TICK_VOLUME;
    player.seekTo(0).then(
      () => player.play(),
      () => {},
    );
  }, [players]);

  return { playTick };
}
