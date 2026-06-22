import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  TextInput,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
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
  Search,
  Settings,
  Receipt,
  Camera,
  AlertCircle,
  RotateCcw,
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { posthog } from '@/lib/posthog';
import { usePremium } from '@/hooks/usePremium';
import { createTheme } from '@/lib/design-system';
import ReceiptCard from '@/components/ReceiptCard';

const theme = createTheme('dark', 'Never lose a receipt again');

type ReceiptItem = {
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
};

type FilterMode = 'all' | 'expiring' | 'highvalue';

function SkeletonCard(): JSX.Element {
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
    <Animated.View
      style={animatedStyle}
      className="rounded-xl bg-dsSurface h-20 w-full mb-3"
    />
  );
}

export default function ActiveReceiptsScreen(): JSX.Element {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isPremium } = usePremium();

  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const buttonScale = useSharedValue(1);
  const buttonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: buttonScale.value }],
  }));

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
      if (searchQuery.length > 0) {
        posthog.capture('receipts_searched', {
          query_length: searchQuery.length,
        });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchReceipts = useCallback(async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    setError(null);
    try {
      const { data, error: sbError } = await supabase
        .from('receipts')
        .select('*')
        .eq('status', 'active')
        .order('return_deadline', { ascending: true });
      if (sbError) throw sbError;
      setReceipts(data || []);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load receipts'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchReceipts();
  }, [fetchReceipts]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    posthog.capture('receipts_refreshed');
    fetchReceipts(true);
  }, [fetchReceipts]);

  const daysUntil = useCallback((deadline: string) => {
    const diff = new Date(deadline).getTime() - new Date().getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }, []);

  const filteredReceipts = useMemo(() => {
    let result = receipts;
    if (debouncedQuery.trim()) {
      const q = debouncedQuery.toLowerCase();
      result = result.filter(
        (r) =>
          r.store_name.toLowerCase().includes(q) ||
          (r.category && r.category.toLowerCase().includes(q)) ||
          (r.notes && r.notes.toLowerCase().includes(q))
      );
    }
    if (filter === 'expiring') {
      const now = new Date();
      result = result.filter((r) => {
        const diff = new Date(r.return_deadline).getTime() - now.getTime();
        const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
        return days < 7;
      });
    }
    if (filter === 'highvalue') {
      result = result.filter((r) => r.total > 100);
    }
    return result;
  }, [receipts, debouncedQuery, filter]);

  const handleReceiptPress = useCallback(
    (item: ReceiptItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      posthog.capture('receipt_viewed', { receipt_id: item.id });
      router.push(`/receipt/${item.id}`);
    },
    [router]
  );

  const handleReceiptLongPress = useCallback(
    async (item: ReceiptItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      posthog.capture('receipt_marked_returned', { receipt_id: item.id });
      setReceipts((prev) => prev.filter((r) => r.id !== item.id));
      try {
        await supabase
          .from('receipts')
          .update({ status: 'returned' })
          .eq('id', item.id);
      } catch {
        // Optimistic update already applied; silent failure acceptable per spec
      }
    },
    []
  );

  const handleFilterChange = useCallback((next: FilterMode) => {
    Haptics.selectionAsync();
    posthog.capture('filter_changed', { filter: next });
    setFilter(next);
  }, []);

  const handleAddReceipt = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    posthog.capture('add_receipt_started');
    if (!isPremium && receipts.length >= 5) {
      router.push('/paywall');
    } else {
      router.push('/add');
    }
  }, [isPremium, receipts.length, router]);

  const handleRetry = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    fetchReceipts();
  }, [fetchReceipts]);

  const handleSettings = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/settings');
  }, [router]);

  const renderItem = useCallback(
    ({ item, index }: { item: ReceiptItem; index: number }) => {
      const days = daysUntil(item.return_deadline);
      const isUrgent = days < 3;
      return (
        <Animated.View
          entering={FadeIn.duration(400).delay(Math.min(index * 80, 400))}
          className={`mb-3 rounded-xl overflow-hidden ${
            isUrgent ? 'border-l-2 border-dsDanger' : ''
          }`}
        >
          <TouchableOpacity
            onPress={() => handleReceiptPress(item)}
            onLongPress={() => handleReceiptLongPress(item)}
            activeOpacity={0.85}
            accessibilityLabel={`Receipt from ${item.store_name}, ${days} days until return deadline`}
            accessibilityRole="button"
            accessibilityHint="Tap to view details, long press to mark as returned"
          >
            <ReceiptCard receipt={item} />
          </TouchableOpacity>
        </Animated.View>
      );
    },
    [daysUntil, handleReceiptPress, handleReceiptLongPress]
  );

  const keyExtractor = useCallback((item: ReceiptItem) => item.id, []);

  const filterChips: { label: string; value: FilterMode }[] = [
    { label: 'All', value: 'all' },
    { label: 'Expiring Soon', value: 'expiring' },
    { label: 'High Value', value: 'highvalue' },
  ];

  return (
    <View className="flex-1 bg-dsBackground">
      {error && !loading && (
        <View className="bg-dsDanger/10 px-4 py-3 flex-row items-center justify-between">
          <View className="flex-row items-center flex-1 mr-3">
            <AlertCircle
              size={18}
              color={theme.palette.danger}
              accessibilityElementsHidden
            />
            <Text className="text-dsDanger text-sm font-medium ml-2 flex-1">
              Couldn't load receipts
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleRetry}
            className="flex-row items-center"
            accessibilityLabel="Retry loading receipts"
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
      )}

      <View className="px-5 pt-6 pb-3 flex-row items-center justify-between">
        <Text className="text-dsText text-2xl font-bold">Active Receipts</Text>
        <TouchableOpacity
          onPress={handleSettings}
          className="p-2 rounded-full active:bg-dsElevated"
          accessibilityLabel="Open settings"
          accessibilityRole="button"
        >
          <Settings
            size={22}
            color={theme.palette.textSecondary}
            accessibilityElementsHidden
          />
        </TouchableOpacity>
      </View>

      <View className="px-5 mb-3">
        <View className={theme.input.search}>
          <Search
            size={18}
            color={theme.palette.textMuted}
            accessibilityElementsHidden
          />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search store, category, notes..."
            placeholderTextColor={theme.palette.textMuted}
            className="flex-1 ml-2 text-dsText text-base"
            accessibilityLabel="Search receipts"
            accessibilityRole="search"
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              accessibilityLabel="Clear search"
              accessibilityRole="button"
            >
              <Text className="text-dsTextMuted text-sm px-1">✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View className="px-5 mb-3">
        <View className="flex-row gap-2">
          {filterChips.map((chip) => {
            const active = filter === chip.value;
            return (
              <TouchableOpacity
                key={chip.value}
                onPress={() => handleFilterChange(chip.value)}
                className={`${theme.button.chip} ${
                  active
                    ? 'bg-dsPrimary border-dsPrimary'
                    : 'bg-dsSurface border-dsBorder'
                }`}
                accessibilityLabel={`Filter by ${chip.label}`}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  className={`text-sm font-medium ${
                    active ? 'text-dsTextInverse' : 'text-dsTextSecondary'
                  }`}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {loading ? (
        <View className="px-5 flex-1">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : receipts.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Receipt
            size={64}
            color={theme.palette.primary}
            accessibilityElementsHidden
          />
          <Text className="text-dsText text-xl font-bold mt-5 text-center">
            No active receipts
          </Text>
          <Text className="text-dsTextSecondary text-base mt-2 text-center leading-5">
            Snap your first receipt and never miss a return window again.
          </Text>
          <TouchableOpacity
            onPress={handleAddReceipt}
            className="mt-8 bg-dsPrimary px-8 py-3.5 rounded-xl active:opacity-90"
            accessibilityLabel="Snap your first receipt"
            accessibilityRole="button"
          >
            <Text className="text-dsTextInverse font-semibold text-base">
              Snap Receipt
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredReceipts}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 8,
            paddingBottom: insets.bottom + 80,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.palette.primary}
            />
          }
          ListEmptyComponent={
            <View className="items-center justify-center py-12">
              <Text className="text-dsTextSecondary text-base">
                No matching receipts
              </Text>
            </View>
          }
        />
      )}

      <View
        className="absolute left-0 right-0 bg-dsBackground/90 border-t border-dsBorder"
        style={{ bottom: 0, paddingBottom: insets.bottom || 16 }}
      >
        <View className="px-5 pt-3 pb-2">
          <TouchableOpacity
            onPressIn={() => {
              buttonScale.value = withTiming(0.97, { duration: 100 });
            }}
            onPressOut={() => {
              buttonScale.value = withTiming(1, { duration: 100 });
            }}
            onPress={handleAddReceipt}
            activeOpacity={1}
            accessibilityLabel="Snap a new receipt"
            accessibilityRole="button"
          >
            <Animated.View
              style={buttonAnimatedStyle}
              className={`${theme.button.primary} w-full py-4 rounded-xl items-center flex-row justify-center`}
            >
              <Camera
                size={20}
                color={theme.palette.textInverse}
                accessibilityElementsHidden
              />
              <Text className="text-dsTextInverse font-semibold text-base ml-2">
                Snap Receipt
              </Text>
            </Animated.View>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}