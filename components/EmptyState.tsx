import React, { useCallback } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import Animated, {
  FadeIn,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { posthog } from '@/lib/posthog';
import { createTheme } from '@/lib/design-system';

const theme = createTheme('dark', 'Never lose a receipt again');

type LucideIconComponent = React.ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
  accessibilityElementsHidden?: boolean;
}>;

interface EmptyStateProps {
  icon: LucideIconComponent;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps): JSX.Element {
  const buttonScale = useSharedValue(1);

  const buttonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: buttonScale.value }],
  }));

  const handleAction = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    posthog.capture('empty_state_action_tapped', {
      title,
      has_callback: !!onAction,
    });
    onAction?.();
  }, [onAction, title]);

  return (
    <Animated.View
      entering={FadeIn.duration(400)}
      className="flex-1 justify-center items-center px-8"
    >
      <View className="mb-4">
        <Icon
          size={64}
          color={theme.palette.primary}
          accessibilityElementsHidden
        />
      </View>

      <Text className="text-lg font-bold text-dsText text-center mb-2">
        {title}
      </Text>

      <Text className="text-sm text-dsTextSecondary text-center mb-6 leading-5">
        {description}
      </Text>

      {actionLabel != null && onAction != null && (
        <TouchableOpacity
          onPressIn={() => {
            buttonScale.value = withTiming(0.96, { duration: 100 });
          }}
          onPressOut={() => {
            buttonScale.value = withTiming(1, { duration: 100 });
          }}
          onPress={handleAction}
          activeOpacity={1}
          accessibilityLabel={actionLabel}
          accessibilityRole="button"
        >
          <Animated.View
            style={buttonAnimatedStyle}
            className={`${theme.button.primary} px-8 py-3.5 rounded-xl items-center justify-center`}
          >
            <Text className="text-dsTextInverse font-semibold text-base">
              {actionLabel}
            </Text>
          </Animated.View>
        </TouchableOpacity>
      )}
    </Animated.View>
  );
}