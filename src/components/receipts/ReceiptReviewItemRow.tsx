import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Trash2, CircleCheck, CircleHelp, Plus } from 'lucide-react-native';
import { colors, radius, spacing, typography } from '../../theme';
import { formatCurrency } from '../../utils/formatting/currency';
import type { ReviewLineItem } from '../../services/receipts/receiptProcessingPipeline';

interface ReceiptReviewItemRowProps {
  item: ReviewLineItem;
  onChange: (changes: Partial<ReviewLineItem>) => void;
  onRemove: () => void;
  onPickDifferentProduct: () => void;
}

/** Low confidence (parser was unsure of the qty/price split, or no product match) gets flagged so the user knows to double-check it. */
function confidenceTone(confidence: number): 'low' | 'medium' | 'high' {
  if (confidence >= 0.75) return 'high';
  if (confidence >= 0.5) return 'medium';
  return 'low';
}

const TONE_COLOR = {
  high: colors.semantic.savings,
  medium: colors.semantic.warning,
  low: colors.semantic.danger,
} as const;

export function ReceiptReviewItemRow({ item, onChange, onRemove, onPickDifferentProduct }: ReceiptReviewItemRowProps) {
  const tone = confidenceTone(item.confidence);
  // item.lineTotal is the receipt's own printed/recognized total for this
  // row — used directly rather than re-deriving unitPrice * quantity, which
  // would reintroduce rounding error for weight-based items (e.g. 0.53kg).
  const displayedTotal = item.lineTotal - item.discountAmount;

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <TextInput
          value={item.rawName}
          onChangeText={(text) => onChange({ rawName: text })}
          style={[styles.input, styles.nameInput, typography.body, { color: colors.text.primary }]}
          placeholder="Product name"
          placeholderTextColor={colors.text.tertiary}
        />
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${item.rawName}`} hitSlop={8}>
          <Trash2 size={18} color={colors.semantic.danger} />
        </Pressable>
      </View>

      <View style={styles.numbersRow}>
        <View style={styles.numberField}>
          <Text style={[typography.micro, { color: colors.text.tertiary }]}>Qty</Text>
          <TextInput
            value={String(item.quantity)}
            onChangeText={(text) => {
              const quantity = Number(text) || 0;
              // A manual correction takes over the total too, since it's no
              // longer the originally-recognized value.
              onChange({ quantity, lineTotal: quantity * item.unitPrice });
            }}
            keyboardType="numeric"
            style={[styles.input, typography.body, { color: colors.text.primary }]}
          />
        </View>
        <View style={styles.numberField}>
          <Text style={[typography.micro, { color: colors.text.tertiary }]}>Unit price</Text>
          <TextInput
            value={String(item.unitPrice)}
            onChangeText={(text) => {
              const unitPrice = Number(text) || 0;
              onChange({ unitPrice, lineTotal: item.quantity * unitPrice });
            }}
            keyboardType="decimal-pad"
            style={[styles.input, typography.body, { color: colors.text.primary }]}
          />
        </View>
        <View style={styles.numberField}>
          <Text style={[typography.micro, { color: colors.text.tertiary }]}>Discount</Text>
          <TextInput
            value={String(item.discountAmount)}
            onChangeText={(text) => onChange({ discountAmount: Number(text) || 0 })}
            keyboardType="decimal-pad"
            style={[styles.input, typography.body, { color: colors.text.primary }]}
          />
        </View>
        <View style={styles.lineTotalField}>
          <Text style={[typography.micro, { color: colors.text.tertiary }]}>Total</Text>
          <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>{formatCurrency(displayedTotal)}</Text>
        </View>
      </View>

      <View style={styles.statusRow}>
        <View style={[styles.confidenceBadge, { borderColor: TONE_COLOR[tone] }]}>
          <Text style={[typography.micro, { color: TONE_COLOR[tone] }]}>
            {tone === 'low' ? 'Low confidence — check this line' : tone === 'medium' ? 'Review suggested' : 'Looks good'}
          </Text>
        </View>

        <Pressable onPress={onPickDifferentProduct} style={styles.matchChip} accessibilityRole="button">
          {item.resolution === 'new-product' ? (
            <>
              <Plus size={12} color={colors.accent.secondary} />
              <Text style={[typography.micro, { color: colors.accent.secondary }]}>New product — tap to match existing</Text>
            </>
          ) : item.resolution === 'auto-match' ? (
            <>
              <CircleCheck size={12} color={colors.semantic.savings} />
              <Text style={[typography.micro, { color: colors.semantic.savings }]} numberOfLines={1}>
                Matched: {item.match.bestMatch?.product.name}
              </Text>
            </>
          ) : (
            <>
              <CircleHelp size={12} color={colors.accent.secondary} />
              <Text style={[typography.micro, { color: colors.accent.secondary }]} numberOfLines={1}>
                Manually matched — tap to change
              </Text>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.glass.border,
    gap: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nameInput: {
    flex: 1,
  },
  numbersRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  numberField: {
    flex: 1,
    gap: spacing.xxs,
  },
  lineTotalField: {
    flex: 1,
    gap: spacing.xxs,
    alignItems: 'flex-end',
  },
  input: {
    backgroundColor: colors.glass.surface,
    borderWidth: 1,
    borderColor: colors.glass.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  confidenceBadge: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  matchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    flexShrink: 1,
  },
});
