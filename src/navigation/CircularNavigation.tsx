import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Plus, X } from 'lucide-react-native';
import { useRouter, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, spacing, typography } from '../theme';
import { NAV_DESTINATIONS } from './destinations';
import { CircularNavigationItem } from './CircularNavigationItem';
import { useHaptics } from '../hooks/useHaptics';
import { useWheelTickSound } from '../hooks/useWheelTickSound';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useAppDispatch } from '../store/hooks';
import { setLastDestination } from '../store/slices/navigationSlice';

const DOME_RADIUS = 170;
const BUTTON_SIZE = 64;
const ITEM_RADIUS = DOME_RADIUS - 54;
const ANCHOR_WIDTH = DOME_RADIUS * 2;
const ANCHOR_HEIGHT = DOME_RADIUS + BUTTON_SIZE / 2;
/** The wheel's pivot point: the button's own center, where the dome's flat base sits. */
const CENTER = { x: ANCHOR_WIDTH / 2, y: ANCHOR_HEIGHT - BUTTON_SIZE / 2 };
const SEGMENT_COUNT = NAV_DESTINATIONS.length;
/** Destinations sit on a full virtual circle, evenly spaced — only the upper half is ever visible. */
const SEGMENT_STEP = 360 / SEGMENT_COUNT;
/** Default rotation so destination 0 starts centered at the top when the wheel opens. */
const DEFAULT_ROTATION = 90;
/** Minimum total angular travel (degrees) before a release counts as a pick rather than a cancel. */
const MOVEMENT_THRESHOLD = 6;
/** How many degrees-per-second of release velocity translate into one extra degree of momentum. */
const MOMENTUM_SECONDS = 0.18;

const BASE_ANGLES = NAV_DESTINATIONS.map((_, index) => index * SEGMENT_STEP);
/** How far (in open-animation progress) each item's reveal is delayed, staggered outward from the default top item. */
const STAGGER_STARTS = NAV_DESTINATIONS.map((_, index) => {
  const distanceFromDefaultTop = Math.min(index * SEGMENT_STEP, 360 - index * SEGMENT_STEP);
  return Math.min(0.5, distanceFromDefaultTop / 360);
});

function normalizeAngle(deg: number): number {
  'worklet';
  return ((deg % 360) + 360) % 360;
}

/**
 * The iPod-click-wheel-inspired circular navigation: a half-circle dome
 * rising from the central button. Mounted once near the root so it floats
 * above every screen without remounting on navigation.
 *
 * Unlike a fixed fan of icons with a traveling highlight, the icons here
 * sit on a full virtual 360° dial (`BASE_ANGLES`, evenly spaced) and
 * physically rotate as one object as the user spins their finger — only
 * the upper half-circle is visible at any moment, so icons scroll into and
 * out of view like a real dial. `rotation` is a single shared value driving
 * every item's position; `activeIndex` is derived from it via
 * useAnimatedReaction (whichever destination currently sits nearest the
 * fixed top-center point), which is also where haptics fire from so they
 * stay in sync during both the live drag and the post-release momentum/
 * snap animation.
 *
 * Gesture: one GestureDetector drives Exclusive(pan, tap) on a plain View
 * — never a Pressable, since mixing RNGH's responder with RN's legacy
 * Touchable responder on one element is a known source of swallowed
 * touches. Pan activates on ordinary small movement (no long-press delay),
 * so the whole interaction reads as "swipe to open," iPod-wheel style.
 * Rotation tracks the finger's angular *delta* frame to frame (not an
 * absolute angle-to-position mapping), so multi-revolution spins and
 * direction reversals behave correctly. On release, the finger's angular
 * velocity projects a momentum target, which is then rounded to the
 * nearest destination and animated there with a spring — "fast flicks
 * carry further." Only once that settle completes does the destination
 * actually confirm and navigate, never mid-drag and never twice.
 */
/** Full-screen flows where the global wheel would float on top of (and block) the screen's own controls — it must not render there at all. */
const HIDDEN_ON_ROUTES = ['/scan'];

export function CircularNavigation() {
  const router = useRouter();
  const pathname = usePathname();
  const dispatch = useAppDispatch();
  const insets = useSafeAreaInsets();
  const { impact, notify } = useHaptics();
  const { playTick } = useWheelTickSound();
  const reducedMotion = useReducedMotion();

  const [isOpen, setIsOpen] = useState(false);
  const [screenReaderEnabled, setScreenReaderEnabled] = useState(false);

  const rotation = useSharedValue(DEFAULT_ROTATION);
  const activeIndex = useSharedValue(0);
  const openProgress = useSharedValue(0);
  const lastTouchAngle = useSharedValue(0);
  const totalTravel = useSharedValue(0);

  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReaderEnabled).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReaderEnabled);
    return () => subscription.remove();
  }, []);

  const closeWheel = useCallback(() => setIsOpen(false), []);

  const requestClose = useCallback(() => {
    if (reducedMotion) {
      openProgress.value = withTiming(0, { duration: 0 }, (finished) => {
        if (finished) runOnJS(closeWheel)();
      });
      return;
    }
    openProgress.value = withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(closeWheel)();
    });
  }, [closeWheel, openProgress, reducedMotion]);

  const openWheel = useCallback(() => {
    impact();
    setIsOpen(true);
    if (reducedMotion) {
      openProgress.value = withTiming(1, { duration: 0 });
      return;
    }
    // A springy, elastic grow — the closest a transform-based animation gets to a "liquid" pop.
    openProgress.value = withSpring(1, { damping: 14, stiffness: 180, mass: 0.9 });
  }, [impact, openProgress, reducedMotion]);

  const toggleWheel = useCallback(() => {
    if (isOpen) {
      requestClose();
    } else {
      rotation.value = DEFAULT_ROTATION;
      openWheel();
    }
  }, [isOpen, requestClose, openWheel, rotation]);

  const navigateToActive = useCallback(() => {
    const destination = NAV_DESTINATIONS[activeIndex.value];
    dispatch(setLastDestination(destination.id));
    notify();
    router.push(destination.route as never);
    requestClose();
  }, [activeIndex, dispatch, notify, router, requestClose]);

  const handleIndexChange = useCallback(() => {
    // impactAsync reads as a clear, perceptible tick on both iOS and
    // Android — selectionAsync is subtler and unreliable enough on some
    // Android devices to be effectively silent, which is the wrong choice
    // for "feel every segment as you scroll."
    impact(Haptics.ImpactFeedbackStyle.Light);
    playTick();
  }, [impact, playTick]);

  const handleSettled = useCallback(() => {
    impact(Haptics.ImpactFeedbackStyle.Medium);
    navigateToActive();
  }, [impact, navigateToActive]);

  // Keeps `activeIndex` reactively derived from `rotation` on the UI thread
  // — whatever destination currently sits nearest the fixed top-center
  // point — and fires a light haptic exactly when that changes. Runs
  // during both the live drag and the post-release momentum/snap, so ticks
  // continue correctly through the inertial settle too.
  useAnimatedReaction(
    () => {
      const targetBaseAngle = normalizeAngle(90 - rotation.value);
      return Math.round(targetBaseAngle / SEGMENT_STEP) % SEGMENT_COUNT;
    },
    (current, previous) => {
      activeIndex.value = current;
      if (previous !== null && current !== previous) {
        runOnJS(handleIndexChange)();
      }
    },
  );

  const panGesture = Gesture.Pan()
    .maxPointers(1)
    .onStart((e) => {
      'worklet';
      totalTravel.value = 0;
      const dx = e.x - BUTTON_SIZE / 2;
      const dy = e.y - BUTTON_SIZE / 2;
      // atan2(-dy, -dx) matches the item-placement convention (0=left, 90=top, 180=right) — see CircularNavigationItem.
      lastTouchAngle.value = normalizeAngle((Math.atan2(-dy, -dx) * 180) / Math.PI);
      runOnJS(openWheel)();
    })
    .onUpdate((e) => {
      'worklet';
      const dx = e.x - BUTTON_SIZE / 2;
      const dy = e.y - BUTTON_SIZE / 2;
      const currentAngle = normalizeAngle((Math.atan2(-dy, -dx) * 180) / Math.PI);

      let delta = currentAngle - lastTouchAngle.value;
      // Shortest signed path — handles the 0/360 wraparound so a crossing
      // doesn't register as a near-360° jump in the wrong direction.
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;

      rotation.value += delta;
      totalTravel.value += Math.abs(delta);
      lastTouchAngle.value = currentAngle;
    })
    .onEnd((e) => {
      'worklet';
      if (totalTravel.value < MOVEMENT_THRESHOLD || openProgress.value < 0.4) {
        // Barely moved, or released while still opening — treat as a cancel, not a pick.
        runOnJS(requestClose)();
        return;
      }

      const dx = e.x - BUTTON_SIZE / 2;
      const dy = e.y - BUTTON_SIZE / 2;
      const radius = Math.max(1, Math.hypot(dx, dy));
      // Tangential angular velocity from linear release velocity: ω = (vy·dx − vx·dy) / r², in deg/s.
      const angularVelocityDegPerSec = ((e.velocityY * dx - e.velocityX * dy) / (radius * radius)) * (180 / Math.PI);
      const momentum = angularVelocityDegPerSec * MOMENTUM_SECONDS;

      // Cap how far momentum can fling the target — otherwise a fast flick
      // can land several segments from where the finger actually was,
      // forcing a long journey to snap there. "Realistic momentum" should
      // nudge the pick by a segment or two, not fling it across the dial.
      const nearestWithoutMomentum = Math.round(rotation.value / SEGMENT_STEP) * SEGMENT_STEP;
      const maxMomentumOffset = 2 * SEGMENT_STEP;
      const projected = rotation.value + momentum;
      const clampedProjected = Math.min(
        nearestWithoutMomentum + maxMomentumOffset,
        Math.max(nearestWithoutMomentum - maxMomentumOffset, projected),
      );
      const snapped = Math.round(clampedProjected / SEGMENT_STEP) * SEGMENT_STEP;

      // A fixed, short duration guarantees navigation fires quickly and
      // predictably, regardless of travel distance — an open-ended spring
      // gating navigation on its own "fully at rest" callback could take
      // seconds to settle after a long, oscillating travel.
      rotation.value = withTiming(snapped, { duration: 260, easing: Easing.out(Easing.back(1.4)) }, (finished) => {
        if (finished) runOnJS(handleSettled)();
      });
    });

  const tapGesture = Gesture.Tap()
    .maxDuration(400)
    .onEnd((_e, success) => {
      'worklet';
      if (success) {
        runOnJS(toggleWheel)();
      }
    });

  // Pan is tried first and only "fails" (handing off to Tap) when there's
  // essentially no movement — so a quick stationary tap always reaches
  // Tap, and any real swipe always reaches Pan.
  const buttonGesture = Gesture.Exclusive(panGesture, tapGesture);

  const domeStyle = useAnimatedStyle(() => {
    const p = openProgress.value;
    // A non-uniform stretch — height leads, width catches up slightly
    // behind — reads as an organic unfurl rather than a flat uniform pop.
    const scaleY = p;
    const scaleX = Math.min(1, p * 1.15);
    const compensate = (DOME_RADIUS / 2) * (1 - scaleY);
    return {
      opacity: interpolate(p, [0, 0.3, 1], [0, 1, 1], Extrapolation.CLAMP),
      transform: [{ translateY: compensate }, { scaleY }, { scaleX }],
    };
  });

  const topIndicatorStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value,
    transform: [{ scale: openProgress.value }],
  }));

  const buttonIconStyle = useAnimatedStyle(() => ({
    opacity: 1 - openProgress.value,
  }));

  const closeIconStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value,
  }));

  // Must come after every hook above (rules of hooks) — the wheel floats on
  // top of every screen globally, so full-screen flows with their own
  // bottom controls (the scanner's capture button) need it absent, not just
  // visually dimmed, or it sits on top of and blocks those controls.
  if (HIDDEN_ON_ROUTES.some((route) => pathname?.startsWith(route))) {
    return null;
  }

  return (
    <View pointerEvents="box-none" style={styles.root}>
      {isOpen ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Close navigation"
        />
      ) : null}

      <View style={[styles.anchor, { marginBottom: insets.bottom + spacing.lg }]} pointerEvents="box-none">
        {isOpen ? (
          <Animated.View style={[styles.dome, domeStyle]} pointerEvents="none">
            <BlurView intensity={55} tint="dark" style={styles.domeBlur} />
            <View style={styles.domeBorder} />
          </Animated.View>
        ) : null}

        {isOpen ? (
          <Animated.View
            style={[
              styles.topIndicator,
              { left: CENTER.x - 3, top: CENTER.y - ITEM_RADIUS - 26 },
              topIndicatorStyle,
            ]}
            pointerEvents="none"
          />
        ) : null}

        {isOpen ? (
          <View style={styles.itemLayer} pointerEvents="box-none">
            {NAV_DESTINATIONS.map((destination, index) => (
              <CircularNavigationItem
                key={destination.id}
                destination={destination}
                index={index}
                baseAngle={BASE_ANGLES[index]}
                centerX={CENTER.x}
                centerY={CENTER.y}
                itemRadius={ITEM_RADIUS}
                rotation={rotation}
                activeIndex={activeIndex}
                openProgress={openProgress}
                staggerStart={STAGGER_STARTS[index]}
              />
            ))}
          </View>
        ) : null}

        {isOpen && screenReaderEnabled ? (
          <AccessibleDestinationList
            onSelect={(index) => {
              activeIndex.value = index;
              navigateToActive();
            }}
            onClose={requestClose}
          />
        ) : null}

        <GestureDetector gesture={buttonGesture}>
          <Animated.View
            style={[styles.button, shadows.glowAccent]}
            accessible
            accessibilityRole="button"
            accessibilityLabel={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
            accessibilityHint={isOpen ? undefined : 'Double tap to open, or swipe in a circle to choose a destination and release to go there'}
            onAccessibilityTap={toggleWheel}
          >
            <BlurView intensity={40} tint="dark" style={styles.buttonBlur}>
              <Animated.View style={[styles.buttonIcon, buttonIconStyle]}>
                <Plus size={26} color={colors.accent.primary} />
              </Animated.View>
              <Animated.View style={[styles.buttonIcon, closeIconStyle]}>
                <X size={22} color={colors.text.primary} />
              </Animated.View>
            </BlurView>
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}

function AccessibleDestinationList({
  onSelect,
  onClose,
}: {
  onSelect: (index: number) => void;
  onClose: () => void;
}) {
  return (
    <View style={styles.accessibleList}>
      <BlurView intensity={48} tint="dark" style={styles.accessibleListBlur}>
        {NAV_DESTINATIONS.map((destination, index) => (
          <Pressable
            key={destination.id}
            onPress={() => onSelect(index)}
            accessibilityRole="button"
            accessibilityLabel={destination.label}
            style={styles.accessibleRow}
          >
            <Text style={[typography.body, { color: colors.text.primary }]}>{destination.label}</Text>
          </Pressable>
        ))}
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.accessibleRow}>
          <Text style={[typography.bodyStrong, { color: colors.semantic.danger }]}>Close</Text>
        </Pressable>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  anchor: {
    width: ANCHOR_WIDTH,
    height: ANCHOR_HEIGHT,
  },
  dome: {
    position: 'absolute',
    bottom: BUTTON_SIZE / 2,
    left: 0,
    width: ANCHOR_WIDTH,
    height: DOME_RADIUS,
    borderTopLeftRadius: DOME_RADIUS,
    borderTopRightRadius: DOME_RADIUS,
    overflow: 'hidden',
  },
  domeBlur: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.glass.surfaceStrong,
  },
  domeBorder: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderColor: colors.glass.borderStrong,
    borderBottomWidth: 0,
    borderTopLeftRadius: DOME_RADIUS,
    borderTopRightRadius: DOME_RADIUS,
  },
  topIndicator: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent.primary,
    shadowColor: colors.accent.primary,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  itemLayer: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: ANCHOR_WIDTH,
    height: ANCHOR_HEIGHT,
  },
  button: {
    position: 'absolute',
    bottom: 0,
    left: (ANCHOR_WIDTH - BUTTON_SIZE) / 2,
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    overflow: 'hidden',
  },
  buttonBlur: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BUTTON_SIZE / 2,
    borderWidth: 1,
    borderColor: colors.accent.primary,
    backgroundColor: colors.glass.surfaceStrong,
  },
  buttonIcon: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessibleList: {
    position: 'absolute',
    bottom: BUTTON_SIZE + spacing.lg,
    left: (ANCHOR_WIDTH - 240) / 2,
    width: 240,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  accessibleListBlur: {
    backgroundColor: colors.glass.surfaceStrong,
    borderWidth: 1,
    borderColor: colors.glass.borderStrong,
    paddingVertical: spacing.sm,
  },
  accessibleRow: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
});
