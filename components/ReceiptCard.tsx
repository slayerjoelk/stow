import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  ShoppingBag,
  Shirt,
  Apple,
  Sofa,
  Dumbbell,
  HelpCircle,
  ChevronRight,
} from 'lucide-react-native';
import { createTheme } from '@/lib/design-system';
import ReturnBadge from '@/components/ReturnBadge';

const theme = createTheme('dark', 'Never lose a receipt again');

type ReceiptStatus = 'active' | 'returned' | 'expired';

type Receipt = {
  id: string;
  user_id: string;
  image_url: string | null;
  store_name: string;
  total: number;
  currency: string;
  purchase_date: string;
  category: string | null;
  return_deadline: string;
  status: ReceiptStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type Props = {
  receipt: Receipt;
  onPress: () => void;
  onLongPress: () => void;
  isUrgent?: boolean;
};

function getCategoryIcon(category: string | null) {
  const c = (category ?? '').toLowerCase();
  if (
    c.includes('cloth') ||
    c.includes('apparel') ||
    c.includes('fashion') ||
    c.includes('shirt') ||
    c.includes('wear')
  ) {
    return Shirt;
  }
  if (
    c.includes('food') ||
    c.includes('grocery') ||
    c.includes('supermarket') ||
    c.includes('restaurant') ||
    c.includes('apple') ||
    c.includes('meal')
  ) {
    return Apple;
  }
  if (
    c.includes('furniture') ||
    c.includes('home') ||
    c.includes('sofa') ||
    c.includes('house') ||
    c.includes('decor')
  ) {
    return Sofa;
  }
  if (
    c.includes('fitness') ||
    c.includes('gym') ||
    c.includes('sport') ||
    c.includes('dumbbell') ||
    c.includes('exercise')
  ) {
    return Dumbbell;
  }
  if (c === '' || c === 'other' || c === 'misc' || c === 'unknown') {
    return HelpCircle;
  }
  return ShoppingBag;
}

function formatCurrency(total: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format(total);
  } catch {
    return `$${total.toFixed(2)}`;
  }
}

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function daysUntil(deadline: string): number {
  const diff = new Date(deadline).getTime() - new Date().getTime();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export default function ReceiptCard({
  receipt,
  onPress,
  onLongPress,
  isUrgent = false,
}: Props): JSX.Element {
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const isDisabled = receipt.status !== 'active';

  useEffect(() => {
    if (isDisabled) {
      scale.value = 1;
      return;
    }
    if (pressed) {
      scale.value = withTiming(0.98, { duration: 100 });
    } else {
      scale.value = withSpring(1, { damping: 15, stiffness: 150 });
    }
  }, [pressed, isDisabled, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const CategoryIcon = getCategoryIcon(receipt.category);
  const daysLeft = daysUntil(receipt.return_deadline);
  const totalFormatted = formatCurrency(receipt.total, receipt.currency);
  const dateFormatted = formatDate(receipt.purchase_date);

  const accessibilityLabel = useMemo(() => {
    return `Receipt from ${receipt.store_name}, total ${totalFormatted}, return window ${daysLeft} days left`;
  }, [receipt.store_name, totalFormatted, daysLeft]);

  const handleLongPress = () => {
    if (!isDisabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onLongPress();
    }
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        if (!isDisabled) {
          setPressed(true);
        }
      }}
      onPressOut={() => {
        setPressed(false);
      }}
      onLongPress={handleLongPress}
      disabled={isDisabled}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
    >
      <Animated.View
        style={animatedStyle}
        className={`
          flex-row items-center gap-3 py-3 bg-dsSurface rounded-xl
          ${isUrgent ? 'pl-3 pr-4 border-l-2 border-dsDanger' : 'px-4'}
          ${isDisabled ? 'opacity-50' : ''}
        `}
        pointerEvents={isDisabled ? 'none' : 'auto'}
      >
        <View className="w-10 h-10 rounded-full bg-dsElevated items-center justify-center">
          <CategoryIcon
            size={20}
            color={theme.palette.primary}
            accessibilityElementsHidden
          />
        </View>

        <View className="flex-1 flex-col">
          <Text
            className="text-dsTextPrimary font-semibold text-base"
            numberOfLines={1}
          >
            {receipt.store_name}
          </Text>
          <Text className="text-dsTextMuted text-xs mt-0.5">
            {dateFormatted}
          </Text>
          <Text className="text-dsTextPrimary font-bold text-sm mt-0.5">
            {totalFormatted}
          </Text>
        </View>

        <View className="flex-col gap-1 items-end">
          <ReturnBadge daysLeft={daysLeft} isUrgent={isUrgent} />
          <ChevronRight
            size={16}
            color={theme.palette.textMuted}
            accessibilityElementsHidden
          />
        </View>
      </Animated.View>
    </Pressable>
  );
}