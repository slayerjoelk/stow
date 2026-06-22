import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  Share,
  Modal,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeIn,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  Calendar,
  Tag,
  Pencil,
  Check,
  Share as ShareIcon,
  Trash2,
  HelpCircle,
  AlertCircle,
  RotateCcw,
  X,
  Receipt,
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { posthog } from '@/lib/posthog';
import { createTheme } from '@/lib/design-system';
import ReturnBadge from '@/components/ReturnBadge';

const theme = createTheme('dark', 'Never lose a receipt again');

interface ReceiptItem {
  id: string;
  user_id: string;
  image_url: string | null;
  store_name: string;
  total: number;
  currency: string;
  purchase_date: string;
  category: string | null;
  return_deadline: string;
  status: 'active' | 'returned' | 'expired';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function SkeletonDetail(): JSX.Element {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(0.4, { duration: 1000 }),
      -1,
      true
    );
  }, [opacity]);
  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <View className="px-5 pt-4">
      <Animated.View
        style={animatedStyle}
        className="aspect-video bg-dsSurface rounded-xl w-full mb-6"
      />
      <Animated.View
        style={animatedStyle}
        className="h-4 bg-dsSurface rounded w-3/4 mb-3"
      />
      <Animated.View
        style={animatedStyle}
        className="h-4 bg-dsSurface rounded w-3/4 mb-3"
      />
      <Animated.View
        style={animatedStyle}
        className="h-4 bg-dsSurface rounded w-3/4 mb-3"
      />
      <Animated.View
        style={animatedStyle}
        className="h-4 bg-dsSurface rounded w-3/4 mb-3"
      />
      <Animated.View
        style={animatedStyle}
        className="h-4 bg-dsSurface rounded w-3/4 mb-3"
      />
    </View>
  );
}

export default function ReceiptDetailScreen(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [receipt, setReceipt] = useState<ReceiptItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showImagePreview, setShowImagePreview] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const fetchReceipt = useCallback(async () => {
    if (!rawId) {
      setError(new Error('Invalid receipt ID'));
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: sbError } = await supabase
        .from('receipts')
        .select('*')
        .eq('id', rawId)
        .single();
      if (sbError) throw sbError;
      if (!data) {
        setReceipt(null);
      } else {
        const item = data as ReceiptItem;
        setReceipt(item);
        setNotesDraft(item.notes || '');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err : new Error('Failed to load receipt details')
      );
    } finally {
      setLoading(false);
    }
  }, [rawId]);

  useEffect(() => {
    fetchReceipt();
  }, [fetchReceipt]);

  const daysRemaining = useMemo(() => {
    if (!receipt) return 0;
    const diff =
      new Date(receipt.return_deadline).getTime() - new Date().getTime();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }, [receipt]);

  const totalWindowDays = useMemo(() => {
    if (!receipt) return 1;
    const diff =
      new Date(receipt.return_deadline).getTime() -
      new Date(receipt.purchase_date).getTime();
    return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }, [receipt]);

  const progressPercent = useMemo(() => {
    if (!receipt) return 0;
    return Math.min(100, Math.max(0, (daysRemaining / totalWindowDays) * 100));
  }, [daysRemaining, totalWindowDays]);

  const formatDate = useCallback((dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }, []);

  const handleImagePress = useCallback(() => {
    if (!receipt?.image_url) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    posthog.capture('receipt_image_previewed', { receipt_id: rawId });
    setShowImagePreview(true);
  }, [receipt, rawId]);

  const handleMarkReturned = useCallback(async () => {
    if (!receipt || receipt.status !== 'active') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    posthog.capture('receipt_marked_returned', { receipt_id: rawId });
    setIsUpdating(true);
    setReceipt((prev) => (prev ? { ...prev, status: 'returned' } : null));
    try {
      await supabase
        .from('receipts')
        .update({ status: 'returned' })
        .eq('id', rawId);
    } catch {
      // Optimistic update retained per spec
    } finally {
      setIsUpdating(false);
    }
  }, [receipt, rawId]);

  const handleShare = useCallback(async () => {
    if (!receipt) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    posthog.capture('receipt_shared', { receipt_id: rawId });
    try {
      await Share.share({
        message: `Receipt from ${receipt.store_name}\nTotal: ${receipt.currency} ${receipt.total.toFixed(2)}\nPurchased: ${formatDate(receipt.purchase_date)}\nReturn deadline: ${formatDate(receipt.return_deadline)}`,
        title: `Receipt: ${receipt.store_name}`,
      });
    } catch {
      // User dismissed share sheet
    }
  }, [receipt, rawId, formatDate]);

  const handleDelete = useCallback(async () => {
    if (!receipt) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    posthog.capture('receipt_deleted', { receipt_id: rawId });
    setIsUpdating(true);
    try {
      await supabase.from('receipts').delete().eq('id', rawId);
      router.back();
    } catch (err) {
      setError(
        err instanceof Error ? err : new Error('Failed to delete receipt')
      );
      setIsUpdating(false);
    }
  }, [receipt, rawId, router]);

  const handleNotesBlur = useCallback(async () => {
    if (!receipt) return;
    setIsEditingNotes(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    posthog.capture('receipt_notes_updated', { receipt_id: rawId });
    try {
      await supabase
        .from('receipts')
        .update({ notes: notesDraft })
        .eq('id', rawId);
      setReceipt((prev) => (prev ? { ...prev, notes: notesDraft } : null));
    } catch {
      // Silent failure acceptable for notes
    }
  }, [receipt, rawId, notesDraft]);

  const handleRetry = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    fetchReceipt();
  }, [fetchReceipt]);

  if (loading) {
    return (
      <View className="flex-1 bg-dsBackground">
        <ScrollView
          contentContainerStyle={{
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 24,
          }}
        >
          <SkeletonDetail />
        </ScrollView>
      </View>
    );
  }

  if (error && !receipt) {
    return (
      <View className="flex-1 bg-dsBackground">
        <View
          className="bg-dsDanger/10 px-4 py-4 flex-row items-center justify-between"
          style={{ marginTop: insets.top }}
        >
          <View className="flex-row items-center flex-1 mr-3">
            <AlertCircle
              size={18}
              color={theme.palette.danger}
              accessibilityElementsHidden
            />
            <Text className="text-dsDanger text-sm font-medium ml-2 flex-1">
              Failed to load receipt details
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleRetry}
            className="flex-row items-center"
            accessibilityLabel="Retry loading receipt"
            accessibilityRole="button"
          >
            <RotateCcw
              size={16}
              color={theme.palette.danger}
              accessibilityElementsHidden
            />
            <Text className="text-dsDanger text-sm font-semibold ml-1.5">
              Retry
            </Text>
          </TouchableOpacity>
        </View>
        <View className="flex-1 items-center justify-center px-8">
          <TouchableOpacity
            onPress={() => router.push('/')}
            className="bg-dsPrimary px-8 py-3.5 rounded-xl active:opacity-90"
            accessibilityLabel="Go back to receipts"
            accessibilityRole="button"
          >
            <Text className="text-dsTextInverse font-semibold text-base">
              Back to Receipts
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!receipt) {
    return (
      <View className="flex-1 bg-dsBackground items-center justify-center px-8">
        <HelpCircle
          size={64}
          color={theme.palette.primary}
          accessibilityElementsHidden
        />
        <Text className="text-dsText text-xl font-bold mt-5 text-center">
          Receipt not found
        </Text>
        <Text className="text-dsTextSecondary text-base mt-2 text-center leading-5">
          This receipt may have been deleted.
        </Text>
        <TouchableOpacity
          onPress={() => router.push('/')}
          className="mt-8 bg-dsPrimary px-8 py-3.5 rounded-xl active:opacity-90"
          accessibilityLabel="Go back to receipts"
          accessibilityRole="button"
        >
          <Text className="text-dsTextInverse font-semibold text-base">
            Back to Receipts
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-dsBackground">
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 24,
          paddingHorizontal: 20,
        }}
      >
        <Animated.View entering={FadeIn.duration(400)}>
          {receipt.image_url ? (
            <TouchableOpacity
              onPress={handleImagePress}
              activeOpacity={0.9}
              accessibilityLabel="Tap to preview receipt image"
              accessibilityRole="button"
            >
              <Image
                source={{ uri: receipt.image_url }}
                className="w-full aspect-[4/3] rounded-xl bg-dsSurface"
                resizeMode="cover"
                accessibilityLabel="Receipt photo"
              />
            </TouchableOpacity>
          ) : (
            <View className="w-full aspect-[4/3] rounded-xl bg-dsSurface items-center justify-center">
              <Receipt
                size={48}
                color={theme.palette.textMuted}
                accessibilityElementsHidden
              />
              <Text className="text-dsTextMuted text-sm mt-2">No image</Text>
            </View>
          )}

          <Text className="text-dsText text-2xl font-bold mt-5">
            {receipt.store_name}
          </Text>
          <Text className="text-dsPrimary text-xl font-bold mt-1">
            {receipt.currency} {receipt.total.toFixed(2)}
          </Text>

          <View className="items-center mt-3">
            <ReturnBadge receipt={receipt} />
          </View>

          <View className="flex-row items-center mt-4 gap-4">
            <View className="flex-row items-center">
              <Calendar
                size={16}
                color={theme.palette.textSecondary}
                accessibilityElementsHidden
              />
              <Text className="text-dsTextSecondary text-sm ml-1.5">
                {formatDate(receipt.purchase_date)}
              </Text>
            </View>
            {receipt.category && (
              <View className="flex-row items-center">
                <Tag
                  size={16}
                  color={theme.palette.textSecondary}
                  accessibilityElementsHidden
                />
                <Text className="text-dsTextSecondary text-sm ml-1.5">
                  {receipt.category}
                </Text>
              </View>
            )}
          </View>

          <View className={`${theme.card.metric} mt-6`}>
            <Text className="text-dsText font-semibold text-base">
              Return window closes in {daysRemaining} day
              {daysRemaining === 1 ? '' : 's'}
            </Text>
            <View className="h-2 bg-dsSurface rounded-full overflow-hidden mt-3">
              <View
                className="h-full bg-dsPrimary rounded-full"
                style={{ width: `${progressPercent}%` }}
              />
            </View>
            <Text className="text-dsTextMuted text-xs mt-2">
              {formatDate(receipt.purchase_date)} →{' '}
              {formatDate(receipt.return_deadline)}
            </Text>
          </View>

          <View className="mt-6">
            <View className="flex-row items-center mb-2">
              <Pencil
                size={16}
                color={theme.palette.textSecondary}
                accessibilityElementsHidden
              />
              <Text className="text-dsTextSecondary text-sm font-medium ml-1.5">
                Notes
              </Text>
            </View>
            <TextInput
              value={notesDraft}
              onChangeText={setNotesDraft}
              onFocus={() => setIsEditingNotes(true)}
              onBlur={handleNotesBlur}
              multiline
              numberOfLines={4}
              placeholder="Add notes about this purchase..."
              placeholderTextColor={theme.palette.textMuted}
              className="bg-dsSurface border border-dsBorder rounded-xl p-3 text-dsText text-base min-h-[100px]"
              textAlignVertical="top"
              accessibilityLabel="Receipt notes"
            />
          </View>

          <View className="mt-6">
            <TouchableOpacity
              onPress={handleMarkReturned}
              disabled={isUpdating || receipt.status !== 'active'}
              className={`${theme.button.primary} w-full py-3.5 rounded-xl items-center flex-row justify-center mb-3 ${
                receipt.status !== 'active' ? 'opacity-50' : ''
              }`}
              accessibilityLabel="Mark receipt as returned"
              accessibilityRole="button"
            >
              <Check
                size={18}
                color={theme.palette.textInverse}
                accessibilityElementsHidden
              />
              <Text className="text-dsTextInverse font-semibold text-base ml-2">
                Mark Returned
              </Text>
            </TouchableOpacity>

            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={handleShare}
                className={`${theme.button.secondary} flex-1 py-3.5 rounded-xl items-center flex-row justify-center`}
                accessibilityLabel="Share receipt"
                accessibilityRole="button"
              >
                <ShareIcon
                  size={18}
                  color={theme.palette.primary}
                  accessibilityElementsHidden
                />
                <Text className="text-dsPrimary font-semibold text-base ml-2">
                  Share
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowDeleteConfirm(true)}
                disabled={isUpdating}
                className={`${theme.button.danger} flex-1 py-3.5 rounded-xl items-center flex-row justify-center`}
                accessibilityLabel="Delete receipt"
                accessibilityRole="button"
              >
                <Trash2
                  size={18}
                  color={theme.palette.danger}
                  accessibilityElementsHidden
                />
                <Text className="text-dsDanger font-semibold text-base ml-2">
                  Delete
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {showDeleteConfirm && (
            <Animated.View
              entering={FadeIn.duration(200)}
              className="mt-4 bg-dsDanger/10 border border-dsDanger/30 rounded-xl p-4"
            >
              <Text className="text-dsDanger font-semibold text-base mb-1">
                Delete this receipt?
              </Text>
              <Text className="text-dsTextSecondary text-sm mb-4">
                This action cannot be undone.
              </Text>
              <View className="flex-row gap-3">
                <TouchableOpacity
                  onPress={() => setShowDeleteConfirm(false)}
                  className="flex-1 bg-dsSurface py-3 rounded-xl items-center border border-dsBorder"
                  accessibilityLabel="Cancel delete"
                  accessibilityRole="button"
                >
                  <Text className="text-dsText font-medium">Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleDelete}
                  className="flex-1 bg-dsDanger py-3 rounded-xl items-center"
                  accessibilityLabel="Confirm delete receipt"
                  accessibilityRole="button"
                >
                  <Text className="text-dsTextInverse font-medium">Delete</Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}
        </Animated.View>
      </ScrollView>

      <Modal
        visible={showImagePreview}
        transparent
        animationType="fade"
        onRequestClose={() => setShowImagePreview(false)}
      >
        <View className="flex-1 bg-black/90 justify-center items-center p-4">
          <TouchableOpacity
            className="absolute top-12 right-4 z-10 p-2"
            onPress={() => setShowImagePreview(false)}
            accessibilityLabel="Close image preview"
            accessibilityRole="button"
          >
            <X size={28} color="#fff" accessibilityElementsHidden />
          </TouchableOpacity>
          {receipt.image_url && (
            <Image
              source={{ uri: receipt.image_url }}
              className="w-full rounded-xl"
              style={{ aspectRatio: 3 / 4 }}
              resizeMode="contain"
              accessibilityLabel="Expanded receipt image"
            />
          )}
        </View>
      </Modal>
    </View>
  );
}