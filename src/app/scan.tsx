import React, { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera as CameraIcon, Image as ImageIcon, X, Check, Plus, RefreshCw } from 'lucide-react-native';
import { colors, radius, spacing, typography } from '../theme';
import { GlassButton } from '../components/glass/GlassButton';
import { LoadingState } from '../components/common/LoadingState';
import { ReceiptReviewItemRow } from '../components/receipts/ReceiptReviewItemRow';
import { SAMPLE_SUPERMARKETS } from '../constants/supermarkets';
import { PRODUCT_CATEGORIES } from '../constants/categories';
import {
  processReceiptImages,
  stageLabel,
  type ProcessingStage,
  type StageProgress,
  type ReviewLineItem,
} from '../services/receipts/receiptProcessingPipeline';
import { buildReceiptForSaving, findDuplicateReceipt, persistReceipt } from '../services/receipts/receiptDistribution';
import { sqliteSupermarketRepository } from '../services/database/sqliteSupermarketRepository';
import { addSupermarket } from '../store/slices/supermarketSlice';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { formatCurrency } from '../utils/formatting/currency';
import type { CurrencyCode, Supermarket } from '../types/entities';

/** Turns a recognized store name into a stable id for an ad-hoc supermarket not in the preset list. */
function slugifySupermarketName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `sm-custom-${slug || 'unknown'}`;
}

type ScanStep = 'capture' | 'segment-captured' | 'processing' | 'review' | 'error';

export default function ScanReceiptScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  const products = useAppSelector((state) => state.products.products);
  const existingReceipts = useAppSelector((state) => state.receipts.receipts);

  const [step, setStep] = useState<ScanStep>('capture');
  const [stage, setStage] = useState<ProcessingStage>('preparing');
  const [stageProgress, setStageProgress] = useState<StageProgress | undefined>(undefined);
  /** Captured image URIs for the current receipt, in order — more than one when a long receipt is scanned in parts. */
  const [segments, setSegments] = useState<string[]>([]);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [ocrSource, setOcrSource] = useState<'mock' | 'provider' | null>(null);
  const [totalConfidence, setTotalConfidence] = useState(1);
  const [parsedTotal, setParsedTotal] = useState<number | null>(null);
  const [rawOcrText, setRawOcrText] = useState<string | null>(null);
  const [showRawOcrText, setShowRawOcrText] = useState(false);

  const [supermarketId, setSupermarketId] = useState<string>(SAMPLE_SUPERMARKETS[0].id);
  /** A store name recognized from the receipt that isn't one of the preset supermarkets — offered as its own selectable chip and persisted on save. */
  const [customSupermarket, setCustomSupermarket] = useState<Supermarket | null>(null);
  const [purchaseDate, setPurchaseDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [currency, setCurrency] = useState<CurrencyCode>('EGP');
  const [items, setItems] = useState<ReviewLineItem[]>([]);
  const [matchPickerItemId, setMatchPickerItemId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const [isCameraReady, setIsCameraReady] = useState(false);

  const runPipeline = async (imageUris: string[]) => {
    setStep('processing');
    setProcessingError(null);
    setStageProgress(undefined);

    try {
      const result = await processReceiptImages(
        imageUris,
        products,
        SAMPLE_SUPERMARKETS.map((s) => s.name),
        (nextStage, progress) => {
          setStage(nextStage);
          setStageProgress(progress);
        },
      );

      setOcrSource(result.ocrSource);
      setTotalConfidence(result.parsed.totalConfidence);
      setParsedTotal(result.parsed.total);
      setItems(result.items);
      setRawOcrText(result.rawText);

      if (result.parsed.supermarketNameGuess) {
        const guess = result.parsed.supermarketNameGuess;
        const match = SAMPLE_SUPERMARKETS.find((s) => s.name.toLowerCase() === guess.toLowerCase());
        if (match) {
          setSupermarketId(match.id);
          setCustomSupermarket(null);
        } else {
          // Not one of the presets — still offer the recognized name rather
          // than silently defaulting to whichever preset happened to be
          // selected before.
          const detected: Supermarket = { id: slugifySupermarketName(guess), name: guess, logoKey: 'default' };
          setCustomSupermarket(detected);
          setSupermarketId(detected.id);
        }
      }
      if (result.parsed.purchaseDateGuess) setPurchaseDate(result.parsed.purchaseDateGuess);
      if (result.parsed.currencyGuess) setCurrency(result.parsed.currencyGuess);

      setStep('review');
    } catch (error) {
      setProcessingError(error instanceof Error ? error.message : 'Something went wrong while reading this receipt.');
      setStep('error');
    }
  };

  /** A photo was just captured or picked — ask whether it's the whole receipt or there's more (a long receipt split across several photos). */
  const addSegment = (uri: string) => {
    setSegments((prev) => [...prev, uri]);
    setStep('segment-captured');
  };

  const handleCapture = async () => {
    if (!cameraRef.current) {
      setProcessingError('Camera is not ready yet. Wait a moment and try again.');
      setStep('error');
      return;
    }
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (!photo?.uri) {
        setProcessingError('No photo was captured. Try again.');
        setStep('error');
        return;
      }
      addSegment(photo.uri);
    } catch (error) {
      setProcessingError(error instanceof Error ? error.message : 'Could not capture a photo. Try again.');
      setStep('error');
    }
  };

  const handlePickFromGallery = async () => {
    // Long receipts are commonly saved as several gallery photos — allow picking them all at once.
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: true });
    if (result.canceled || result.assets.length === 0) return;
    setSegments((prev) => [...prev, ...result.assets.map((asset) => asset.uri)]);
    setStep('segment-captured');
  };

  const handleScanAnotherSegment = () => setStep('capture');

  const handleProcessSegments = () => runPipeline(segments);

  const handleRetry = () => {
    if (segments.length > 0) runPipeline(segments);
  };

  const handleStartOver = () => {
    setSegments([]);
    setStep('capture');
  };

  const updateItem = (id: string, changes: Partial<ReviewLineItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, resolution: 'removed' } : item)));
  };

  const addManualItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        rawName: '',
        quantity: 1,
        unitPrice: 0,
        lineTotal: 0,
        discountAmount: 0,
        confidence: 1,
        match: { bestMatch: null, alternates: [], extractedPackage: null },
        resolution: 'new-product',
        newProductCategory: 'other',
        newProductUnit: 'pcs',
        newProductUnitSize: 1,
      },
    ]);
  };

  const visibleItems = items.filter((item) => item.resolution !== 'removed');
  const computedTotal = visibleItems.reduce((sum, item) => sum + item.lineTotal - item.discountAmount, 0);
  const totalMismatch =
    parsedTotal !== null && totalConfidence < 0.85 && Math.abs(computedTotal - parsedTotal) > Math.max(1, parsedTotal * 0.03);

  const handleConfirm = async () => {
    if (visibleItems.length === 0) {
      Alert.alert('Add at least one product', 'This receipt has no items to save.');
      return;
    }
    if (visibleItems.some((item) => !item.rawName.trim())) {
      Alert.alert('Check product names', 'Every item needs a name before saving.');
      return;
    }

    const result = buildReceiptForSaving({ supermarketId, purchaseDate, currency, items: items });

    const duplicate = findDuplicateReceipt(existingReceipts, {
      supermarketId: result.receipt.supermarketId,
      purchaseDate: result.receipt.purchaseDate,
      totalAmount: result.receipt.totalAmount,
    });

    const proceedWithSave = async () => {
      setIsSaving(true);
      try {
        if (customSupermarket && customSupermarket.id === supermarketId) {
          // The receipt references this id via a foreign key — make sure the
          // row actually exists before (or alongside) that insert — and add
          // it to Redux so every other screen recognizes the name immediately.
          await sqliteSupermarketRepository.upsert(customSupermarket);
          dispatch(addSupermarket(customSupermarket));
        }
        await persistReceipt(result, dispatch);
        router.replace('/(main)/receipts');
      } catch (error) {
        setIsSaving(false);
        Alert.alert(
          'Could not save this receipt',
          error instanceof Error ? error.message : 'An unknown error occurred while saving. Your scanned image is still available to retry.',
        );
      }
    };

    if (duplicate) {
      Alert.alert(
        'Possible duplicate receipt',
        `A receipt from this supermarket on ${duplicate.purchaseDate} for ${formatCurrency(duplicate.totalAmount, duplicate.currency)} already exists. Save this one anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save anyway', style: 'destructive', onPress: proceedWithSave },
        ],
      );
      return;
    }

    await proceedWithSave();
  };

  if (step === 'segment-captured') {
    return (
      <View style={[styles.centered, { padding: spacing.xl }]}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back to app" style={[styles.backButton, { top: insets.top + spacing.md }]}>
          <X size={22} color={colors.text.primary} />
        </Pressable>
        <Text style={[typography.heading3, { color: colors.text.primary, textAlign: 'center', marginBottom: spacing.sm }]}>
          {segments.length === 1 ? 'Part captured' : `${segments.length} parts captured`}
        </Text>
        <Text style={[typography.body, { color: colors.text.secondary, textAlign: 'center', marginBottom: spacing.lg }]}>
          Long receipt? Capture the next part so nothing gets cut off, or process it now if you've got it all.
        </Text>
        <GlassButton label="Scan another part" onPress={handleScanAnotherSegment} variant="primary" icon={<Plus size={16} color={colors.accent.primary} />} />
        <GlassButton
          label="Process receipt"
          onPress={handleProcessSegments}
          variant="secondary"
          icon={<Check size={16} color={colors.text.primary} />}
          style={{ marginTop: spacing.md }}
        />
        <GlassButton label="Start over" onPress={handleStartOver} variant="ghost" style={{ marginTop: spacing.md }} />
      </View>
    );
  }

  if (step === 'processing') {
    return (
      <View style={styles.centered}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back to app" style={[styles.backButton, { top: insets.top + spacing.md }]}>
          <X size={22} color={colors.text.primary} />
        </Pressable>
        <LoadingState label={stageLabel(stage, stageProgress)} />
      </View>
    );
  }

  if (step === 'error') {
    return (
      <View style={[styles.centered, { padding: spacing.xl }]}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back to app" style={[styles.backButton, { top: insets.top + spacing.md }]}>
          <X size={22} color={colors.text.primary} />
        </Pressable>
        <Text style={[typography.heading3, { color: colors.text.primary, textAlign: 'center', marginBottom: spacing.sm }]}>
          Couldn't read this receipt
        </Text>
        <Text style={[typography.body, { color: colors.text.secondary, textAlign: 'center', marginBottom: spacing.lg }]}>
          {processingError}
        </Text>
        <GlassButton label="Retry" onPress={handleRetry} variant="primary" icon={<RefreshCw size={16} color={colors.accent.primary} />} />
        <GlassButton label="Start over" onPress={handleStartOver} variant="secondary" style={{ marginTop: spacing.md }} />
      </View>
    );
  }

  if (step === 'review') {
    const matchPickerItem = items.find((item) => item.id === matchPickerItemId);

    return (
      <View style={styles.flex}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: insets.top + spacing.lg, paddingBottom: spacing.xxxl }}>
          <View style={styles.headerRow}>
            <Text style={[typography.heading1, { color: colors.text.primary }]}>Review receipt</Text>
            <Pressable onPress={handleStartOver} accessibilityRole="button" accessibilityLabel="Cancel">
              <X size={24} color={colors.text.secondary} />
            </Pressable>
          </View>

          {ocrSource === 'mock' ? (
            <View style={styles.mockBanner}>
              <Text style={[typography.caption, { color: colors.semantic.warning }]}>
                Development preview: this used sample recognition data, not a real OCR provider. Review every field before saving.
              </Text>
            </View>
          ) : null}

          {totalMismatch ? (
            <View style={styles.mismatchBanner}>
              <Text style={[typography.caption, { color: colors.semantic.danger }]}>
                The items add up to {formatCurrency(computedTotal, currency)}, but the receipt's printed total looks like{' '}
                {formatCurrency(parsedTotal ?? 0, currency)}. Double-check the items below.
              </Text>
            </View>
          ) : null}

          {rawOcrText ? (
            <Pressable onPress={() => setShowRawOcrText((v) => !v)} style={styles.rawTextToggle}>
              <Text style={[typography.caption, { color: colors.text.secondary }]}>
                {showRawOcrText ? 'Hide' : 'Show'} raw OCR text (debug)
              </Text>
            </Pressable>
          ) : null}
          {showRawOcrText && rawOcrText ? (
            <View style={styles.rawTextBox}>
              <Text selectable style={[typography.caption, { color: colors.text.primary }]}>
                {rawOcrText}
              </Text>
            </View>
          ) : null}

          <Text style={[typography.caption, { color: colors.text.secondary, marginBottom: spacing.sm }]}>Supermarket</Text>
          <View style={styles.chipRow}>
            {customSupermarket ? (
              <Pressable
                onPress={() => setSupermarketId(customSupermarket.id)}
                style={[styles.chip, supermarketId === customSupermarket.id && styles.chipActive]}
              >
                <Text
                  style={[
                    typography.caption,
                    { color: supermarketId === customSupermarket.id ? colors.text.primary : colors.text.secondary },
                  ]}
                >
                  {customSupermarket.name} (detected)
                </Text>
              </Pressable>
            ) : null}
            {SAMPLE_SUPERMARKETS.map((sm) => (
              <Pressable
                key={sm.id}
                onPress={() => setSupermarketId(sm.id)}
                style={[styles.chip, supermarketId === sm.id && styles.chipActive]}
              >
                <Text style={[typography.caption, { color: supermarketId === sm.id ? colors.text.primary : colors.text.secondary }]}>
                  {sm.name}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.lg, marginBottom: spacing.sm }]}>
            Purchase date
          </Text>
          <TextInput
            value={purchaseDate}
            onChangeText={setPurchaseDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.text.tertiary}
            style={[styles.input, typography.body, { color: colors.text.primary, width: 160 }]}
          />

          <View style={[styles.itemsHeaderRow, { marginTop: spacing.lg }]}>
            <Text style={[typography.caption, { color: colors.text.secondary }]}>Items ({visibleItems.length})</Text>
            <Pressable onPress={addManualItem} style={styles.addItemButton} accessibilityRole="button" accessibilityLabel="Add item manually">
              <Plus size={14} color={colors.accent.primary} />
              <Text style={[typography.captionStrong, { color: colors.accent.primary }]}>Add item</Text>
            </Pressable>
          </View>

          {visibleItems.map((item) => (
            <ReceiptReviewItemRow
              key={item.id}
              item={item}
              onChange={(changes) => updateItem(item.id, changes)}
              onRemove={() => removeItem(item.id)}
              onPickDifferentProduct={() => setMatchPickerItemId(item.id)}
            />
          ))}

          <View style={styles.totalRow}>
            <Text style={[typography.bodyStrong, { color: colors.text.primary }]}>Total</Text>
            <Text style={[typography.financialMedium, { color: colors.text.primary }]}>{formatCurrency(computedTotal, currency)}</Text>
          </View>

          <GlassButton
            label={isSaving ? 'Saving…' : 'Save receipt'}
            onPress={handleConfirm}
            variant="primary"
            disabled={isSaving}
            icon={<Check size={18} color={colors.accent.primary} />}
            style={{ marginTop: spacing.xl }}
          />
        </ScrollView>

        <Modal visible={!!matchPickerItem} transparent animationType="slide" onRequestClose={() => setMatchPickerItemId(null)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalSheet}>
              <Text style={[typography.heading2, { color: colors.text.primary, marginBottom: spacing.md }]}>Match product</Text>

              {matchPickerItem ? (
                <ScrollView style={{ maxHeight: 360 }}>
                  <Pressable
                    style={styles.modalOption}
                    onPress={() => {
                      updateItem(matchPickerItem.id, { resolution: 'new-product', selectedProductId: undefined });
                      setMatchPickerItemId(null);
                    }}
                  >
                    <Text style={[typography.bodyStrong, { color: colors.accent.secondary }]}>Treat as a new product</Text>
                  </Pressable>

                  {[...(matchPickerItem.match.bestMatch ? [matchPickerItem.match.bestMatch] : []), ...matchPickerItem.match.alternates].map(
                    (candidate) => (
                      <Pressable
                        key={candidate.product.id}
                        style={styles.modalOption}
                        onPress={() => {
                          updateItem(matchPickerItem.id, { resolution: 'manual-match', selectedProductId: candidate.product.id });
                          setMatchPickerItemId(null);
                        }}
                      >
                        <Text style={[typography.body, { color: colors.text.primary }]}>{candidate.product.name}</Text>
                        <Text style={[typography.micro, { color: colors.text.tertiary }]}>
                          {Math.round(candidate.confidence * 100)}% match · {candidate.product.unitSize} {candidate.product.unit}
                        </Text>
                      </Pressable>
                    ),
                  )}

                  <Text style={[typography.micro, { color: colors.text.tertiary, marginTop: spacing.sm }]}>Or pick from all products</Text>
                  {products.map((product) => (
                    <Pressable
                      key={product.id}
                      style={styles.modalOption}
                      onPress={() => {
                        updateItem(matchPickerItem.id, { resolution: 'manual-match', selectedProductId: product.id });
                        setMatchPickerItemId(null);
                      }}
                    >
                      <Text style={[typography.body, { color: colors.text.primary }]}>{product.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}

              {matchPickerItem?.resolution === 'new-product' ? (
                <View style={{ marginTop: spacing.md }}>
                  <Text style={[typography.caption, { color: colors.text.secondary, marginBottom: spacing.sm }]}>
                    Category for this new product
                  </Text>
                  <View style={styles.chipRow}>
                    {PRODUCT_CATEGORIES.map((category) => (
                      <Pressable
                        key={category.id}
                        onPress={() => updateItem(matchPickerItem.id, { newProductCategory: category.id })}
                        style={[styles.chip, matchPickerItem.newProductCategory === category.id && styles.chipActive]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            { color: matchPickerItem.newProductCategory === category.id ? colors.text.primary : colors.text.secondary },
                          ]}
                        >
                          {category.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              <GlassButton label="Close" onPress={() => setMatchPickerItemId(null)} variant="ghost" style={{ marginTop: spacing.md }} />
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  if (!permission) {
    return <View style={styles.flex} />;
  }

  if (!permission.granted) {
    return (
      <View style={[styles.centered, { padding: spacing.xl }]}>
        <Text style={[typography.heading3, { color: colors.text.primary, textAlign: 'center', marginBottom: spacing.md }]}>
          Camera access needed
        </Text>
        <Text style={[typography.body, { color: colors.text.secondary, textAlign: 'center', marginBottom: spacing.lg }]}>
          BasketWise scans your receipts to build your price history. You can also upload a photo instead.
        </Text>
        <GlassButton label="Grant camera access" onPress={requestPermission} variant="primary" />
        <GlassButton label="Upload from gallery" onPress={handlePickFromGallery} variant="secondary" style={{ marginTop: spacing.md }} />
        <GlassButton label="Cancel" onPress={() => router.back()} variant="ghost" style={{ marginTop: spacing.md }} />
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      {/* The native camera preview is a plain background layer — overlay UI lives in an
          independent sibling on top, so it's never at the mercy of how the native camera
          view composites its own children (a real risk on some Android camera implementations). */}
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setIsCameraReady(true)} />

      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View style={[styles.overlay, { paddingTop: insets.top + spacing.md }]}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close scanner" style={styles.closeButton}>
            <X size={22} color={colors.text.primary} />
          </Pressable>
        </View>
        <View style={styles.guideFrame} pointerEvents="none" />
        <View style={[styles.controls, { paddingBottom: insets.bottom + spacing.xl }]}>
          <Pressable onPress={handlePickFromGallery} accessibilityRole="button" accessibilityLabel="Upload from gallery" style={styles.secondaryControl}>
            <ImageIcon size={22} color={colors.text.primary} />
          </Pressable>
          <Pressable onPress={handleCapture} accessibilityRole="button" accessibilityLabel="Capture receipt" style={styles.captureButton}>
            <CameraIcon size={28} color={colors.text.inverse} />
          </Pressable>
          <View style={styles.secondaryControl} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background.primary },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background.primary },
  overlay: { paddingHorizontal: spacing.lg },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButton: {
    position: 'absolute',
    left: spacing.lg,
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.glass.surfaceStrong,
    borderWidth: 1,
    borderColor: colors.glass.border,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  guideFrame: {
    position: 'absolute',
    top: '20%',
    left: '8%',
    right: '8%',
    bottom: '28%',
    borderWidth: 2,
    borderColor: colors.accent.primary,
    borderRadius: radius.lg,
    opacity: 0.8,
  },
  controls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: spacing.xl,
  },
  secondaryControl: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureButton: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: colors.accent.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  mockBanner: {
    backgroundColor: colors.semantic.warningMuted,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  mismatchBanner: {
    backgroundColor: colors.semantic.dangerMuted,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  rawTextToggle: {
    marginBottom: spacing.sm,
  },
  rawTextBox: {
    backgroundColor: colors.glass.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glass.border,
  },
  chipActive: {
    backgroundColor: colors.accent.primaryMuted,
    borderColor: colors.accent.primary,
  },
  input: {
    backgroundColor: colors.glass.surface,
    borderWidth: 1,
    borderColor: colors.glass.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  itemsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  addItemButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.glass.border,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.overlay.scrim,
  },
  modalSheet: {
    backgroundColor: colors.background.secondary,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    maxHeight: '80%',
  },
  modalOption: {
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.glass.border,
  },
});
