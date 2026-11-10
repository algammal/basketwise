import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, Circle } from 'react-native-svg';
import { colors, radius, spacing, typography } from '../../theme';
import { formatCurrency } from '../../utils/formatting/currency';

export interface CashFlowPoint {
  label: string;
  value: number;
}

interface CashFlowTrajectoryChartProps {
  data: CashFlowPoint[];
  height?: number;
  /** Index to highlight with a floating tooltip, defaults to the highest point. */
  highlightIndex?: number;
}

interface Point {
  x: number;
  y: number;
}

/** Catmull-Rom → cubic Bezier conversion for a smooth, continuous curve through every point. */
function buildSmoothPath(points: Point[]): string {
  if (points.length < 2) return '';
  let path = `M ${points[0].x} ${points[0].y}`;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }

  return path;
}

const CHART_PADDING_TOP = 36;

export function CashFlowTrajectoryChart({ data, height = 180, highlightIndex }: CashFlowTrajectoryChartProps) {
  const [width, setWidth] = useState(0);

  const resolvedHighlightIndex = useMemo(() => {
    if (highlightIndex !== undefined) return highlightIndex;
    let maxIndex = 0;
    data.forEach((point, index) => {
      if (point.value > data[maxIndex].value) maxIndex = index;
    });
    return maxIndex;
  }, [data, highlightIndex]);

  if (data.length < 2 || width === 0) {
    return (
      <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width === 0 ? null : (
          <Text style={[typography.caption, { color: colors.text.tertiary }]}>Not enough data yet.</Text>
        )}
      </View>
    );
  }

  const plotHeight = height - CHART_PADDING_TOP;
  const values = data.map((d) => d.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const range = Math.max(1, maxValue - minValue);

  const points: Point[] = data.map((point, index) => ({
    x: (index / (data.length - 1)) * width,
    y: CHART_PADDING_TOP + plotHeight - ((point.value - minValue) / range) * plotHeight * 0.85 - plotHeight * 0.1,
  }));

  const linePath = buildSmoothPath(points);
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`;

  const highlight = points[resolvedHighlightIndex];
  const tooltipWidth = 108;
  const tooltipX = Math.min(Math.max(highlight.x - tooltipWidth / 2, 0), width - tooltipWidth);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="cashFlowFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.accent.primary} stopOpacity={0.35} />
            <Stop offset="1" stopColor={colors.accent.primary} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={areaPath} fill="url(#cashFlowFill)" />
        <Path d={linePath} stroke={colors.accent.primary} strokeWidth={2.5} fill="none" strokeLinecap="round" />
        <Circle cx={highlight.x} cy={highlight.y} r={4} fill={colors.text.primary} stroke={colors.accent.primary} strokeWidth={2} />
      </Svg>
      <View
        style={[
          styles.tooltip,
          { left: tooltipX, top: Math.max(0, highlight.y - 54), width: tooltipWidth },
        ]}
      >
        <Text style={[typography.micro, { color: colors.text.secondary }]}>{data[resolvedHighlightIndex].label}</Text>
        <Text style={[typography.captionStrong, { color: colors.text.primary }]}>
          {formatCurrency(data[resolvedHighlightIndex].value)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tooltip: {
    position: 'absolute',
    backgroundColor: colors.background.elevated,
    borderWidth: 1,
    borderColor: colors.glass.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignItems: 'center',
  },
});
