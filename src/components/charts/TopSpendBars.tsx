import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, typography } from '../../theme';

export interface TopSpendEntry {
  label: string;
  amount: number;
  color: string;
}

interface TopSpendBarsProps {
  entries: TopSpendEntry[];
  height?: number;
}

export function TopSpendBars({ entries, height = 96 }: TopSpendBarsProps) {
  const maxAmount = Math.max(1, ...entries.map((e) => e.amount));

  return (
    <View style={[styles.row, { height }]}>
      {entries.map((entry) => {
        const barHeight = Math.max(8, (entry.amount / maxAmount) * height);
        return (
          <View key={entry.label} style={styles.column}>
            <View style={[styles.bar, { height: barHeight, backgroundColor: entry.color }]} />
          </View>
        );
      })}
    </View>
  );
}

export function TopSpendLabels({ entries }: { entries: TopSpendEntry[] }) {
  return (
    <View style={styles.labelRow}>
      {entries.map((entry) => (
        <Text key={entry.label} style={[typography.micro, { color: colors.text.tertiary, flex: 1, textAlign: 'center' }]}>
          {entry.label}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: spacing.md,
  },
  column: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  bar: {
    width: 28,
    borderRadius: radius.sm,
  },
  labelRow: {
    flexDirection: 'row',
    marginTop: spacing.xs,
  },
});
