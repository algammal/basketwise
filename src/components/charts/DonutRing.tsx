import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { colors } from '../../theme';

export interface DonutRingSegment {
  value: number; // 0-100, segments should sum to <= 100
  color: string;
}

interface DonutRingProps {
  segments: DonutRingSegment[];
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  children?: React.ReactNode;
}

/**
 * SVG-based ring (no Skia/Victory needed) — segments drawn clockwise
 * starting at 12 o'clock, matching the reference design's "Spent %" and
 * "Share Ratio" rings. `children` renders centered inside the ring.
 */
export function DonutRing({ segments, size = 96, strokeWidth = 10, trackColor = colors.glass.surfaceStrong, children }: DonutRingProps) {
  const radius = (size - strokeWidth) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <G rotation="-90" origin={`${center}, ${center}`}>
          <Circle cx={center} cy={center} r={radius} stroke={trackColor} strokeWidth={strokeWidth} fill="none" />
          {segments.map((segment, index) => {
            const segmentLength = (segment.value / 100) * circumference;
            const offset = (cumulative / 100) * circumference;
            cumulative += segment.value;
            return (
              <Circle
                key={index}
                cx={center}
                cy={center}
                r={radius}
                stroke={segment.color}
                strokeWidth={strokeWidth}
                fill="none"
                strokeDasharray={`${segmentLength} ${circumference - segmentLength}`}
                strokeDashoffset={-offset}
                strokeLinecap="round"
              />
            );
          })}
        </G>
      </Svg>
      {children}
    </View>
  );
}
