import { useState, useEffect, useMemo } from 'react';
import { Text } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { posthog } from '@/lib/posthog';

type ReturnBadgeProps = {
  deadline: string;
  size?: 'sm' | 'md';
};

type BadgeStyle = {
  backgroundColorClass: string;
  textColorClass: string;
  label: string;
  accessibilityLabel: string;
};

function computeDaysRemaining(deadline: string): number {
  const now = new Date();
  const end = new Date(deadline);
  now.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.ceil((end.getTime() - now.getTime()) / msPerDay);
}

function getBadgeStyle(daysLeft: number): BadgeStyle {
  if (daysLeft < 0) {
    return {
      backgroundColorClass: 'bg-dsTextMuted/15',
      textColorClass: 'text-dsTextMuted',
      label: 'Expired',
      accessibilityLabel: 'Return expired',
    };
  }
  if (daysLeft === 0) {
    return {
      backgroundColorClass: 'bg-dsDanger/15',
      textColorClass: 'text-dsDanger',
      label: 'Today',
      accessibilityLabel: 'Return expires today',
    };
  }
  if (daysLeft < 7) {
    return {
      backgroundColorClass: 'bg-dsDanger/15',
      textColorClass: 'text-dsDanger',
      label: `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`,
      accessibilityLabel: `Return expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
    };
  }
  if (daysLeft <= 14) {
    return {
      backgroundColorClass: 'bg-dsWarning/15',
      textColorClass: 'text-dsWarning',
      label: `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`,
      accessibilityLabel: `Return expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
    };
  }
  return {
    backgroundColorClass: 'bg-dsSuccess/15',
    textColorClass: 'text-dsSuccess',
    label: `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`,
    accessibilityLabel: `Return expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
  };
}

export default function ReturnBadge({ deadline, size = 'md' }: ReturnBadgeProps): JSX.Element {
  const [daysLeft, setDaysLeft] = useState<number>(0);

  useEffect(() => {
    const days = computeDaysRemaining(deadline);
    setDaysLeft(days);
    posthog.capture('return_badge_computed', {
      days_left: days,
      deadline,
      urgency:
        days < 0 ? 'expired' : days < 7 ? 'danger' : days <= 14 ? 'warning' : 'safe',
    });
  }, [deadline]);

  const style = useMemo(() => getBadgeStyle(daysLeft), [daysLeft]);
  const textSizeClass = size === 'sm' ? 'text-xs' : 'text-sm';

  return (
    <Animated.View
      entering={FadeIn.duration(300)}
      className={`rounded-full px-2 py-0.5 ${style.backgroundColorClass}`}
      accessibilityLabel={style.accessibilityLabel}
      accessibilityRole="text"
      accessibilityElementsHidden={false}
      accessibilityLiveRegion="polite"
    >
      <Text className={`${textSizeClass} font-semibold ${style.textColorClass}`}>
        {style.label}
      </Text>
    </Animated.View>
  );
}