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
import { EmptyState } from '../../components/common/EmptyState';
import { getSupermarketName } from '../../components/common/SupermarketLogo';
import { colors, radius, spacing, typography } from '../../theme';
import { useAppSelector } from '../../store/hooks';
import { selectDashboard } from '../../store/selectors';
import { PRODUCT_CATEGORIES } from '../../constants/categories';
import { formatMonthLabel, formatReceiptDate } from '../../utils/formatting/date';

/** Palette for the category bars — colour is presentation only; every amount is real. */
const CATEGORY_COLORS = [colors.accent.tertiary, '#D7C2F7', colors.accent.secondary];
const EXPOSURE_COLORS = [colors.accent.primary, colors.accent.tertiary, colors.accent.secondary];

function categoryLabel(categoryId: string): string {
  return PRODUCT_CATEGORIES.find((category) => category.id === categoryId)?.label ?? categoryId;
}

function initialsOf(name: string): string {
  return name
    .replace(/[^a-zA-Z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('') || '?';
}

export default function OverviewScreen() {
  const router = useRouter();
  const dashboard = useAppSelector(selectDashboard);
  const month = dashboard.month;

  const topSpendEntries = dashboard.topCategories.map((entry, index) => ({
    label: categoryLabel(entry.categoryId),
    amount: entry.amount,
    color: CATEGORY_COLORS[index % CATEGORY_COLORS.length],
  }));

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
                {dashboard.monthlyBudget.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </Text>
              <Text style={[typography.body, { color: colors.text.secondary }]}>EGP</Text>
            </View>
            {dashboard.monthlyBudget > 0 ? (
              <View style={styles.bufferRow}>
                {dashboard.remaining >= 0 ? (
                  <TrendingUp size={14} color={colors.semantic.savings} />
                ) : (
                  <TrendingDown size={14} color={colors.semantic.danger} />
                )}
                <Text
                  style={[
                    typography.caption,
                    { color: dashboard.remaining >= 0 ? colors.semantic.savings : colors.semantic.danger },
                  ]}
                >
                  {dashboard.remaining >= 0
                    ? `${Math.round(dashboard.remaining).toLocaleString()} EGP left`
                    : `${Math.round(Math.abs(dashboard.remaining)).toLocaleString()} EGP over`}
                </Text>
              </View>
            ) : (
              <Pressable onPress={() => router.push('/(main)/budget')} accessibilityRole="button">
                <Text style={[typography.caption, { color: colors.accent.primary, marginTop: spacing.xs }]}>
                  Set your monthly budget
                </Text>
              </Pressable>
            )}
          </View>

          <DonutRing
            segments={[{ value: dashboard.spentPercent, color: colors.accent.primary }]}
            size={88}
            strokeWidth={9}
          >
            <Text style={[typography.micro, { color: colors.text.secondary }]}>Spent</Text>
            <Text style={[typography.heading3, { color: colors.text.primary }]}>
              {Math.round(dashboard.spentPercent)}%
            </Text>
          </DonutRing>
        </View>

        <View style={styles.divider} />

        <View style={styles.statRow}>
          <View style={styles.statBlock}>
            <Text style={[typography.micro, { color: colors.text.tertiary }]}>Spent</Text>
            <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>
              {Math.round(dashboard.totalSpent).toLocaleString()}
            </Text>
          </View>
          <View style={styles.statBlock}>
            <Text style={[typography.micro, { color: colors.text.tertiary }]}>Daily Burn</Text>
            <Text style={[typography.bodyStrong, { color: colors.semantic.savings }]}>
              {Math.round(dashboard.dailyBurn)} EGP
            </Text>
          </View>
          <View style={styles.statBlock}>
            <Text style={[typography.micro, { color: colors.text.tertiary }]}>Est. Surplus</Text>
            <Text style={[typography.bodyStrong, { color: colors.accent.tertiary }]}>
              {dashboard.projectedSurplusPercent === null
                ? '—'
                : `${dashboard.projectedSurplusPercent >= 0 ? '+' : ''}${dashboard.projectedSurplusPercent.toFixed(1)}%`}
            </Text>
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

        {dashboard.totalSpent > 0 ? (
          <>
            <View style={{ marginTop: spacing.lg }}>
              <CashFlowTrajectoryChart data={dashboard.weeklySpend} />
            </View>

            <View style={[styles.rowBetween, { marginTop: spacing.md }]}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.accent.primary }]} />
                <Text style={[typography.caption, { color: colors.text.secondary }]}>
                  Spent this month:{' '}
                  <Text style={{ color: colors.text.primary }}>
                    {Math.round(dashboard.totalSpent).toLocaleString()}
                  </Text>
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.accent.tertiary }]} />
                <Text style={[typography.caption, { color: colors.text.secondary }]}>
                  Receipts: <Text style={{ color: colors.text.primary }}>{dashboard.recentReceipts.length > 0 ? dashboard.supermarketSpend.length : 0} stores</Text>
                </Text>
              </View>
            </View>
          </>
        ) : (
          <Text style={[typography.caption, { color: colors.text.tertiary, marginTop: spacing.lg }]}>
            No spending recorded this month yet.
          </Text>
        )}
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
              segments={
                dashboard.essentialsSharePercent === null
                  ? []
                  : [
                      { value: dashboard.essentialsSharePercent, color: colors.accent.primary },
                      { value: 100 - dashboard.essentialsSharePercent, color: colors.accent.tertiary },
                    ]
              }
              size={88}
              strokeWidth={10}
            >
              <Text style={[typography.heading3, { color: colors.text.primary }]}>
                {dashboard.essentialsSharePercent === null ? '—' : `${Math.round(dashboard.essentialsSharePercent)}%`}
              </Text>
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

          {dashboard.topCategories.length > 0 ? (
            <>
              <TopSpendBars entries={topSpendEntries} height={88} />
              <TopSpendLabels entries={topSpendEntries} />

              <Text style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.sm }]}>
                <Text style={{ color: colors.accent.tertiary, fontWeight: '700' }}>{topSpendEntries[0].label}</Text>{' '}
                tops{' '}
                <Text style={{ color: colors.text.primary, fontWeight: '700' }}>
                  {Math.round(topSpendEntries[0].amount).toLocaleString()} EGP
                </Text>
              </Text>
            </>
          ) : (
            <Text style={[typography.caption, { color: colors.text.tertiary }]}>
              Match scanned items to products to see category spend.
            </Text>
          )}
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
        {dashboard.supermarketSpend.length > 0 ? (
          dashboard.supermarketSpend.map((row, index) => {
            const color = EXPOSURE_COLORS[index % EXPOSURE_COLORS.length];
            return (
              <View key={row.supermarketId} style={styles.exposureRow}>
                <View style={[styles.exposureBadge, { backgroundColor: `${color}26`, borderColor: color }]}>
                  <Text style={[typography.micro, { color, fontWeight: '700' }]}>{initialsOf(row.name)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>{row.name}</Text>
                </View>
                <View style={styles.exposureAmountColumn}>
                  <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>
                    {Math.round(row.amount).toLocaleString()} EGP
                  </Text>
                  <View style={styles.exposureTrack}>
                    <View style={[styles.exposureFill, { width: `${row.sharePercent}%`, backgroundColor: color }]} />
                  </View>
                </View>
              </View>
            );
          })
        ) : (
          <Text style={[typography.caption, { color: colors.text.tertiary, padding: spacing.sm }]}>
            Scan a receipt to see where your money goes.
          </Text>
        )}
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
      {dashboard.priceMovements.length > 0 ? (
        <View style={[styles.twoColumnRow, styles.sectionGap]}>
          {dashboard.priceMovements.map((item) => {
            const isDrop = item.deltaPercent < 0;
            const deltaColor = isDrop ? colors.semantic.savings : colors.semantic.danger;
            return (
              <GlassCard key={item.productId} style={styles.halfCard}>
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
                      {item.deltaPercent.toFixed(1)}%
                    </Text>
                  </View>
                </View>
                <Text style={[typography.bodyStrong, { color: colors.text.primary, marginTop: spacing.sm }]}>
                  {item.name}
                </Text>
                {item.brand ? <Text style={[typography.micro, { color: colors.text.tertiary }]}>{item.brand}</Text> : null}
                <View style={styles.priceRow}>
                  <Text style={[typography.caption, styles.strikethrough]}>
                    {Math.round(item.previousPrice)} EGP
                  </Text>
                  <Text style={[typography.bodyStrong, { color: deltaColor }]}>{Math.round(item.latestPrice)} EGP</Text>
                </View>
              </GlassCard>
            );
          })}
        </View>
      ) : (
        <GlassCard style={styles.sectionGap}>
          <Text style={[typography.caption, { color: colors.text.tertiary }]}>
            Scan the same product more than once to track how its price moves.
          </Text>
        </GlassCard>
      )}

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
        {dashboard.recentReceipts.length > 0 ? (
          dashboard.recentReceipts.map((receipt) => (
            <Pressable
              key={receipt.id}
              style={styles.receiptRow}
              onPress={() => router.push('/(main)/receipts')}
              accessibilityRole="button"
              accessibilityLabel={getSupermarketName(receipt.supermarketId)}
            >
              <View style={styles.receiptIconWrap}>
                <Store size={18} color={colors.text.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.cardTitleRow}>
                  <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>
                    {getSupermarketName(receipt.supermarketId)}
                  </Text>
                  {receipt.status === 'confirmed' ? (
                    <View style={styles.verifiedBadge}>
                      <CheckCircle2 size={11} color={colors.semantic.savings} />
                      <Text style={[typography.micro, { color: colors.semantic.savings }]}>Verified</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[typography.micro, { color: colors.text.tertiary }]}>
                  {receipt.itemCount} Items • {formatReceiptDate(receipt.purchaseDate)}
                </Text>
              </View>
              <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>
                {receipt.totalAmount.toFixed(2)} EGP
              </Text>
            </Pressable>
          ))
        ) : (
          <EmptyState
            title="No receipts yet"
            message="Scan your first receipt to start tracking spending, prices and categories."
            actionLabel="Scan Receipt"
            onActionPress={() => router.push('/scan')}
          />
        )}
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
