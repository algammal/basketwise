import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, interpolate, interpolateColor, Extrapolation, type SharedValue } from 'react-native-reanimated';
import * as LucideIcons from 'lucide-react-native';
import { colors, radius } from '../theme';
import type { NavDestination } from './destinations';

interface CircularNavigationItemProps {
  destination: NavDestination;
  /** This item's fixed angle (degrees) on the virtual full circle, before rotation is applied. */
  baseAngle: number;
  centerX: number;
  centerY: number;
  itemRadius: number;
  /** Current wheel rotation, in degrees — shared across all items so they move together as one dial. */
  rotation: SharedValue<number>;
  activeIndex: SharedValue<number>;
  index: number;
  openProgress: SharedValue<number>;
  /** 0..1 fraction of the open animation after which this item starts appearing — staggers the reveal. */
  staggerStart: number;
}

const ICON_SIZE = 44;

function normalizeAngle(deg: number): number {
  'worklet';
  return ((deg % 360) + 360) % 360;
}

/**
 * One destination icon on the wheel. Its screen position is derived every
 * frame from the shared `rotation` value — the icon physically travels
 * around the dial as the user spins it, rather than sitting at a fixed
 * spot with just a traveling highlight. Purely a visual indicator, not an
 * independent tap target — selecting is spin-and-release only, by design.
 */
export function CircularNavigationItem({
  destination,
  baseAngle,
  centerX,
  centerY,
  itemRadius,
  rotation,
  activeIndex,
  index,
  openProgress,
  staggerStart,
}: CircularNavigationItemProps) {
  const IconComponent = (LucideIcons as unknown as Record<string, React.ComponentType<{ size?: number; color?: string }>>)[
    toPascalCase(destination.icon)
  ];

  const containerStyle = useAnimatedStyle(() => {
    const effectiveAngle = normalizeAngle(baseAngle + rotation.value);
    const theta = (effectiveAngle * Math.PI) / 180;
    const offsetX = -itemRadius * Math.cos(theta);
    const offsetY = -itemRadius * Math.sin(theta);

    // Only the upper half-circle (0..180, where 90 = straight up) is inside
    // the visible dome. Measuring distance from 90 handles both edges
    // symmetrically and sidesteps the 0/360 wraparound discontinuity that a
    // direct range check on effectiveAngle would hit — items fade smoothly
    // as they approach either edge instead of popping in and out.
    const distanceFromTop = Math.abs(effectiveAngle - 90);
    const edgeFade = interpolate(distanceFromTop, [75, 90], [1, 0], Extrapolation.CLAMP);

    const isSelected = activeIndex.value === index;
    const staggeredProgress = interpolate(openProgress.value, [staggerStart, 1], [0, 1], Extrapolation.CLAMP);

    return {
      transform: [
        { translateX: offsetX },
        { translateY: offsetY },
        { scale: staggeredProgress * (isSelected ? 1.3 : 0.92) },
      ],
      opacity: staggeredProgress * edgeFade,
    };
  });

  const iconWrapStyle = useAnimatedStyle(() => {
    const isSelected = activeIndex.value === index;
    return {
      backgroundColor: interpolateColor(
        isSelected ? 1 : 0,
        [0, 1],
        [
          destination.emphasized ? colors.accent.primaryMuted : colors.glass.surfaceStrong,
          colors.accent.primary,
        ],
      ),
      borderColor: isSelected ? colors.accent.primary : colors.glass.border,
    };
  });

  return (
    <Animated.View
      style={[styles.container, { left: centerX - ICON_SIZE / 2, top: centerY - ICON_SIZE / 2 }, containerStyle]}
      accessible
      accessibilityRole="none"
      accessibilityLabel={destination.label}
      importantForAccessibility="no"
    >
      <Animated.View style={[styles.iconWrap, iconWrapStyle]}>
        {IconComponent ? <IconComponent size={22} color={colors.text.primary} /> : null}
      </Animated.View>
    </Animated.View>
  );
}

function toPascalCase(kebab: string): string {
  return kebab
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    width: ICON_SIZE,
    height: ICON_SIZE,
  },
  iconWrap: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
