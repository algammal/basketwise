import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Bell,
  ChevronRight,
  RefreshCw,
  ScanLine,
  TrendingUp,
  TrendingDown,
  CircleDot,
  CheckCircle2,
  Store,
} from 'lucide-react-native';
import { MainLayout } from '../../layouts/MainLayout';
import { GlassCard } from '../../components/glass/GlassCard';
import { DonutRing } from '../../components/charts/DonutRing';
import { CashFlowTrajectoryChart } from '../../components/charts/CashFlowTrajectoryChart';
import { TopSpendBars, TopSpendLabels } from '../../components/charts/TopSpendBars';
import { colors, radius, spacing, typography } from '../../theme';
import { useAppSelector } from '../../store/hooks';
import { formatMonthLabel, currentMonthIso } from '../../utils/formatting/date';

/**
 * Illustrative dashboard figures matching the approved visual reference.
 * Real figures are computed from receipt/budget state elsewhere (Budget,
 * Planning, Price Intelligence) — this screen's exact numbers are a design
 * reference, not a live calculation, pending that data existing for real.
 */
const ALLOCATED_CAP = 6500;
const SPENT_PERCENT = 65;
const BUFFER_INTACT = 1500;
const BURN_CAP = 10000;
const DAILY_BURN = 216;
const EST_SURPLUS_PERCENT = 18.5;

const CASH_FLOW_DATA = [
  { label: 'W1', value: 950 },
  { label: 'W2', value: 1180 },
  { label: 'W3', value: 1420 },
  { label: 'W4', value: 980 },
  { label: 'W5', value: 640 },
  { label: 'W6', value: 1340 },
];
const GROCERY_BURN = 4850;
const PANTRY_STOCKS = 1650;

const SHARE_RATIO_PERCENT = 72;

const TOP_SPEND = [
  { label: 'Meat', amount: 1260, color: colors.accent.tertiary },
  { label: 'Dairy', amount: 1820, color: '#D7C2F7' },
  { label: 'Oil', amount: 980, color: colors.accent.secondary },
];

interface ExposureRow {
  id: string;
  initials: string;
  name: string;
  branch: string;
  amount: number;
  color: string;
  widthPercent: number;
}

const SUPERMARKET_EXPOSURE: ExposureRow[] = [
  { id: 'crf', initials: 'CRF', name: 'Carrefour', branch: 'Maadi City Centre', amount: 2850, color: colors.accent.primary, widthPercent: 85 },
  { id: 'spn', initials: 'SPN', name: 'Spinneys', branch: 'Mall of Arabia', amount: 1940, color: colors.accent.tertiary, widthPercent: 58 },
  { id: 'mtr', initials: 'MTR', name: 'Metro Market', branch: 'Zamalek Branch', amount: 1710, color: colors.accent.secondary, widthPercent: 51 },
];

interface CommodityDelta {
  id: string;
  name: string;
  brand: string;
  oldPrice: number;
  newPrice: number;
  deltaPercent: number;
}

const COMMODITY_RADAR: CommodityDelta[] = [
  { id: 'olive-oil', name: 'Olive Oil 1L', brand: 'Abu Auf Extra', oldPrice: 320, newPrice: 280, deltaPercent: -12.5 },
  { id: 'sunflower-oil', name: 'Sunflower Oil', brand: 'Crystal 2.2L', oldPrice: 215, newPrice: 233, deltaPercent: 8.4 },
];

interface AuditedReceipt {
  id: string;
  name: string;
  itemCount: number;
  when: string;
  amount: number;
}

const AUDITED_RECEIPTS: AuditedReceipt[] = [
  { id: 'r1', name: 'Hyper One Zayed', itemCount: 18, when: 'Yesterday 19:42', amount: 1245.5 },
  { id: 'r2', name: 'Spinneys Gourmet', itemCount: 6, when: '22 Oct 2024', amount: 680.0 },
];

export default function OverviewScreen() {
  const router = useRouter();
  const month = useAppSelector((state) => state.budget.currentBudget?.month) ?? currentMonthIso();

  return (
    <MainLayout>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.brandIcon}>
            <CircleDot size={18} color={colors.accent.primary} />
          </View>
          <View>
            <View style={styles.brandTitleRow}>
              <Text style={[typography.heading2, { color: colors.text.primary }]}>BasketWise</Text>
              <View style={styles.aiBadge}>
                <Text style={[typography.micro, { color: colors.accent.primary }]}>AI</Text>
              </View>
            </View>
            <Text style={[typography.caption, { color: colors.text.secondary }]}>Smart Grocery Vault</Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View style={styles.monthPill}>
            <View style={styles.monthDot} />
            <Text style={[typography.caption, { color: colors.text.primary }]}>{formatMonthLabel(month)}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Notifications" style={styles.bellButton}>
            <Bell size={20} color={colors.text.secondary} />
            <View style={styles.bellDot} />
          </Pressable>
        </View>
      </View>

      {/* Allocated Cap */}
      <GlassCard elevated style={styles.sectionGap}>
        <View style={styles.rowBetween}>
          <Text style={[typography.micro, styles.eyebrow]}>ALLOCATED CAP</Text>
          <View style={styles.safeTierBadge}>
            <Text style={[typography.micro, { color: colors.accent.primary }]}>Safe Tier</Text>
          </View>
        </View>

        <View style={[styles.rowBetween, { alignItems: 'center', marginTop: spacing.sm }]}>
          <View style={{ flex: 1 }}>
            <View style={styles.amountRow}>
              <Text style={[typography.financialLarge, { color: colors.text.primary }]}>
                {ALLOCATED_CAP.toLocaleString()}
              </Text>
              <Text style={[typography.body, { color: colors.text.secondary }]}>.00 EGP</Text>
            </View>
            <View style={styles.bufferRow}>
              <TrendingUp size={14} color={colors.semantic.savings} />
              <Text style={[typography.caption, { color: colors.semantic.savings }]}>
                +{BUFFER_INTACT.toLocaleString()} EGP Buffer intact
              </Text>
            </View>
          </View>

          <DonutRing segments={[{ value: SPENT_PERCENT, color: colors.accent.primary }]} size={88} strokeWidth={9}>
            <Text style={[typography.micro, { color: colors.text.secondary }]}>Spent</Text>
            <Text style={[typography.heading3, { color: colors.text.primary }]}>{SPENT_PERCENT}%</Text>
          </DonutRing>
        </View>

        <View style={styles.divider} />

        <View style={styles.statRow}>
          <View style={styles.statBlock}>
            <Text style={[typography.micro, { color: colors.text.tertiary }]}>Burn Cap</Text>
            <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>{BURN_CAP.toLocaleString()}</Text>
          </View>
          <View style={styles.statBlock}>
            <Text style={[typography.micro, { color: colors.text.tertiary }]}>Daily Burn</Text>
            <Text style={[typography.bodyStrong, { color: colors.semantic.savings }]}>{DAILY_BURN} EGP</Text>
          </View>
          <View style={styles.statBlock}>
            <Text style={[typography.micro, { color: colors.text.tertiary }]}>Est. Surplus</Text>
            <Text style={[typography.bodyStrong, { color: colors.accent.tertiary }]}>+{EST_SURPLUS_PERCENT}%</Text>
          </View>
        </View>
      </GlassCard>

      {/* Action cards */}
      <View style={[styles.actionRow, styles.sectionGap]}>
        <Pressable style={styles.scanCard} onPress={() => router.push('/scan')} accessibilityRole="button" accessibilityLabel="Scan Receipt">
          <View style={styles.scanIconWrap}>
            <ScanLine size={20} color={colors.text.inverse} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.bodyStrong, { color: colors.text.inverse }]}>Scan Receipt</Text>
            <Text style={[typography.micro, { color: 'rgba(8,13,24,0.65)' }]}>OCR Instant Audit</Text>
          </View>
          <ChevronRight size={18} color={colors.text.inverse} />
        </Pressable>

        <Pressable
          style={styles.rebalanceCard}
          onPress={() => router.push('/(main)/planning')}
          accessibilityRole="button"
          accessibilityLabel="Rebalance"
        >
          <RefreshCw size={18} color={colors.text.secondary} />
          <Text style={[typography.bodyStrong, { color: colors.text.primary, marginTop: spacing.xs }]}>Rebalance</Text>
          <View style={styles.rowBetween}>
            <Text style={[typography.micro, { color: colors.text.tertiary }]}>Optimize Stores</Text>
            <View style={styles.negativeBadge}>
              <Text style={[typography.micro, { color: colors.semantic.savings }]}>-9%</Text>
            </View>
          </View>
        </Pressable>
      </View>

      {/* Cash Flow Trajectory */}
      <GlassCard style={styles.sectionGap}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={[typography.heading3, { color: colors.text.primary }]}>Cash Flow Trajectory</Text>
            <Text style={[typography.caption, { color: colors.text.secondary }]}>Weekly Grocery Burn vs Baseline</Text>
          </View>
          <View style={styles.segmentedControl}>
            <Text style={[typography.micro, styles.segmentInactive]}>7D</Text>
            <View style={styles.segmentActive}>
              <Text style={[typography.micro, { color: colors.text.inverse }]}>Month</Text>
            </View>
            <Text style={[typography.micro, styles.segmentInactive]}>Year</Text>
          </View>
        </View>

        <View style={{ marginTop: spacing.lg }}>
          <CashFlowTrajectoryChart data={CASH_FLOW_DATA} highlightIndex={2} />
        </View>

        <View style={[styles.rowBetween, { marginTop: spacing.md }]}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.accent.primary }]} />
            <Text style={[typography.caption, { color: colors.text.secondary }]}>
              Grocery Burn: <Text style={{ color: colors.text.primary }}>{GROCERY_BURN.toLocaleString()}</Text>
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.accent.tertiary }]} />
            <Text style={[typography.caption, { color: colors.text.secondary }]}>
              Pantry Stocks: <Text style={{ color: colors.text.primary }}>{PANTRY_STOCKS.toLocaleString()}</Text>
            </Text>
          </View>
        </View>
      </GlassCard>

      {/* Share Ratio + Top Spend */}
      <View style={[styles.twoColumnRow, styles.sectionGap]}>
        <GlassCard style={styles.halfCard}>
          <View style={styles.cardTitleRow}>
            <View style={[styles.legendDot, { backgroundColor: colors.accent.primary }]} />
            <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>Share Ratio</Text>
          </View>
          <Text style={[typography.micro, { color: colors.text.tertiary, marginBottom: spacing.md }]}>
            Essentials vs Discretionary
          </Text>

          <View style={{ alignItems: 'center' }}>
            <DonutRing
              segments={[
                { value: SHARE_RATIO_PERCENT, color: colors.accent.primary },
                { value: 100 - SHARE_RATIO_PERCENT, color: colors.accent.tertiary },
              ]}
              size={88}
              strokeWidth={10}
            >
              <Text style={[typography.heading3, { color: colors.text.primary }]}>{SHARE_RATIO_PERCENT}%</Text>
              <Text style={[typography.micro, { color: colors.text.tertiary }]}>Ratio</Text>
            </DonutRing>
          </View>

          <View style={[styles.rowBetween, { marginTop: spacing.md }]}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.accent.primary }]} />
              <Text style={[typography.micro, { color: colors.text.secondary }]}>Staple</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.accent.tertiary }]} />
              <Text style={[typography.micro, { color: colors.text.secondary }]}>Lux</Text>
            </View>
          </View>
        </GlassCard>

        <GlassCard style={styles.halfCard}>
          <View style={styles.rowBetween}>
            <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>Top Spend</Text>
            <View style={styles.liveBadge}>
              <Text style={[typography.micro, { color: colors.accent.tertiary }]}>Live</Text>
            </View>
          </View>
          <Text style={[typography.micro, { color: colors.text.tertiary, marginBottom: spacing.md }]}>
            Highest Value Tranches
          </Text>

          <TopSpendBars entries={TOP_SPEND} height={88} />
          <TopSpendLabels entries={TOP_SPEND} />

          <Text style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.sm }]}>
            <Text style={{ color: colors.accent.tertiary, fontWeight: '700' }}>Dairy</Text> tops{' '}
            <Text style={{ color: colors.text.primary, fontWeight: '700' }}>1,820 EGP</Text>
          </Text>
        </GlassCard>
      </View>

      {/* Supermarket Exposure */}
      <View style={[styles.rowBetween, styles.sectionHeaderRow]}>
        <View style={styles.cardTitleRow}>
          <View style={[styles.legendDot, { backgroundColor: colors.accent.primary }]} />
          <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>Supermarket Exposure</Text>
        </View>
        <Pressable onPress={() => router.push('/(main)/price-intelligence')} accessibilityRole="button" accessibilityLabel="View supermarket details">
          <Text style={[typography.captionStrong, { color: colors.accent.primary }]}>Details</Text>
        </Pressable>
      </View>
      <Text style={[typography.micro, { color: colors.text.tertiary, marginBottom: spacing.sm }]}>
        Cart optimization across top Egyptian retailers
      </Text>
      <GlassCard style={styles.sectionGap}>
        {SUPERMARKET_EXPOSURE.map((row) => (
          <View key={row.id} style={styles.exposureRow}>
            <View style={[styles.exposureBadge, { backgroundColor: `${row.color}26`, borderColor: row.color }]}>
              <Text style={[typography.micro, { color: row.color, fontWeight: '700' }]}>{row.initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>{row.name}</Text>
              <Text style={[typography.micro, { color: colors.text.tertiary }]}>{row.branch}</Text>
            </View>
            <View style={styles.exposureAmountColumn}>
              <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>{row.amount.toLocaleString()} EGP</Text>
              <View style={styles.exposureTrack}>
                <View style={[styles.exposureFill, { width: `${row.widthPercent}%`, backgroundColor: row.color }]} />
              </View>
            </View>
          </View>
        ))}
      </GlassCard>

      {/* Commodity Radar */}
      <View style={[styles.rowBetween, styles.sectionHeaderRow]}>
        <View style={styles.cardTitleRow}>
          <View style={[styles.legendDot, { backgroundColor: colors.accent.primary }]} />
          <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>Commodity Radar</Text>
        </View>
        <View style={styles.deltaPill}>
          <Text style={[typography.micro, { color: colors.text.secondary }]}>Delta vs Last Wk</Text>
        </View>
      </View>
      <View style={[styles.twoColumnRow, styles.sectionGap]}>
        {COMMODITY_RADAR.map((item) => {
          const isDrop = item.deltaPercent < 0;
          const deltaColor = isDrop ? colors.semantic.savings : colors.semantic.danger;
          return (
            <GlassCard key={item.id} style={styles.halfCard}>
              <View style={styles.flexEndRow}>
                <View
                  style={[
                    styles.deltaBadge,
                    { backgroundColor: isDrop ? colors.accent.primaryMuted : colors.semantic.dangerMuted },
                  ]}
                >
                  {isDrop ? <TrendingDown size={12} color={deltaColor} /> : <TrendingUp size={12} color={deltaColor} />}
                  <Text style={[typography.micro, { color: deltaColor }]}>
                    {isDrop ? '' : '+'}
                    {item.deltaPercent}%
                  </Text>
                </View>
              </View>
              <Text style={[typography.bodyStrong, { color: colors.text.primary, marginTop: spacing.sm }]}>{item.name}</Text>
              <Text style={[typography.micro, { color: colors.text.tertiary }]}>{item.brand}</Text>
              <View style={styles.priceRow}>
                <Text style={[typography.caption, styles.strikethrough]}>{item.oldPrice} EGP</Text>
                <Text style={[typography.bodyStrong, { color: deltaColor }]}>{item.newPrice} EGP</Text>
              </View>
            </GlassCard>
          );
        })}
      </View>

      {/* Audited Receipts */}
      <View style={[styles.rowBetween, styles.sectionHeaderRow]}>
        <View>
          <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>Audited Receipts</Text>
          <Text style={[typography.micro, { color: colors.text.tertiary }]}>OCR digitized itemized logs</Text>
        </View>
        <Pressable onPress={() => router.push('/(main)/receipts')} accessibilityRole="button" accessibilityLabel="View all receipts">
          <Text style={[typography.captionStrong, { color: colors.accent.primary }]}>View All</Text>
        </Pressable>
      </View>
      <GlassCard style={{ padding: spacing.xs, marginBottom: spacing.xl }}>
        {AUDITED_RECEIPTS.map((receipt) => (
          <Pressable
            key={receipt.id}
            style={styles.receiptRow}
            onPress={() => router.push('/(main)/receipts')}
            accessibilityRole="button"
            accessibilityLabel={receipt.name}
          >
            <View style={styles.receiptIconWrap}>
              <Store size={18} color={colors.text.secondary} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.cardTitleRow}>
                <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>{receipt.name}</Text>
                <View style={styles.verifiedBadge}>
                  <CheckCircle2 size={11} color={colors.semantic.savings} />
                  <Text style={[typography.micro, { color: colors.semantic.savings }]}>Verified</Text>
                </View>
              </View>
              <Text style={[typography.micro, { color: colors.text.tertiary }]}>
                {receipt.itemCount} Items • {receipt.when}
              </Text>
            </View>
            <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>{receipt.amount.toFixed(2)} EGP</Text>
          </Pressable>
        ))}
      </GlassCard>
    </MainLayout>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.lg,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  brandIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accent.primary,
    backgroundColor: colors.accent.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  aiBadge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.accent.primaryMuted,
  },
  headerRight: {
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.glass.surface,
    borderWidth: 1,
    borderColor: colors.glass.border,
  },
  monthDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent.primary,
  },
  bellButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.semantic.danger,
  },
  sectionGap: {
    marginBottom: spacing.xl,
  },
  sectionHeaderRow: {
    marginBottom: spacing.xxs,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flexEndRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  eyebrow: {
    color: colors.text.tertiary,
    letterSpacing: 0.6,
  },
  safeTierBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.accent.primaryMuted,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  bufferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    marginTop: spacing.xs,
  },
  divider: {
    height: 1,
    backgroundColor: colors.glass.border,
    marginVertical: spacing.lg,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statBlock: {
    gap: spacing.xxs,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  scanCard: {
    flex: 1,
    backgroundColor: colors.accent.primary,
    borderRadius: radius.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  scanIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: 'rgba(8,13,24,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rebalanceCard: {
    flex: 1,
    backgroundColor: colors.glass.surface,
    borderWidth: 1,
    borderColor: colors.glass.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  negativeBadge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.accent.primaryMuted,
  },
  segmentedControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.glass.surface,
    borderRadius: radius.pill,
    padding: 3,
  },
  segmentInactive: {
    color: colors.text.tertiary,
    paddingHorizontal: spacing.sm,
  },
  segmentActive: {
    backgroundColor: colors.accent.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  twoColumnRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  halfCard: {
    flex: 1,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  liveBadge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.accent.tertiaryMuted,
  },
  exposureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  exposureBadge: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exposureAmountColumn: {
    width: 120,
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  exposureTrack: {
    width: '100%',
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.glass.surfaceStrong,
    overflow: 'hidden',
  },
  exposureFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  deltaPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.pill,
    backgroundColor: colors.glass.surfaceStrong,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  strikethrough: {
    color: colors.text.tertiary,
    textDecorationLine: 'line-through',
  },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  receiptIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.glass.surfaceStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.accent.primaryMuted,
  },
});
