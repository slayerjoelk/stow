import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  Image,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import Animated, {
  FadeIn,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import * as Crypto from 'expo-crypto';
import {
  Camera,
  RotateCcw,
  DollarSign,
  Calendar,
  Tag,
  FileText,
  AlertTriangle,
  Receipt,
  Crown,
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { posthog } from '@/lib/posthog';
import { useAuth } from '@/hooks/useAuth';
import { usePremium } from '@/hooks/usePremium';
import { createTheme } from '@/lib/design-system';

const theme = createTheme('dark', 'Never lose a receipt again');

type Step = 'capture' | 'review' | 'saving';

const CATEGORIES: string[] = [
  'Electronics',
  'Clothing',
  'Groceries',
  'Home',
  'Sports',
  'Other',
];

function formatDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

function addDays(dateStr: string, days: number): string {
  const date = new Date(dateStr);
  date.setDate(date.getDate() + days);
  return formatDate(date);
}

function sanitizeTotal(value: string): string {
  let cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = parts[0] + '.' + parts.slice(1).join('');
  }
  return cleaned;
}

export default function AddReceiptScreen(): JSX.Element {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { isPremium } = usePremium();

  const [step, setStep] = useState<Step>('capture');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [store, setStore] = useState('');
  const [total, setTotal] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(formatDate(new Date()));
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptCount, setReceiptCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  const [loadingText, setLoadingText] = useState('Uploading image...');
  const pulseOpacity = useSharedValue(1);
  const takePhotoScale = useSharedValue(1);
  const saveButtonScale = useSharedValue(1);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }));

  const takePhotoButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: takePhotoScale.value }],
  }));

  const saveButtonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: saveButtonScale.value }],
  }));

  useEffect(() => {
    if (step === 'saving') {
      pulseOpacity.value = withRepeat(
        withTiming(0.4, { duration: 1000 }),
        -1,
        true
      );
      const interval = setInterval(() => {
        setLoadingText((prev) =>
          prev === 'Uploading image...' ? 'Saving receipt...' : 'Uploading image...'
        );
      }, 1500);
      return () => clearInterval(interval);
    }
  }, [step, pulseOpacity]);

  useEffect(() => {
    let cancelled = false;
    async function fetchActiveCount() {
      try {
        if (!user) {
          if (!cancelled) setLoading(false);
          return;
        }
        const { count, error: countError } = await supabase
          .from('receipts')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'active')
          .eq('user_id', user.id);

        if (cancelled) return;
        if (countError) throw countError;
        setReceiptCount(count || 0);
      } catch {
        if (!cancelled) setReceiptCount(0);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchActiveCount();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const isBlocked = !isPremium && receiptCount >= 5;

  const handleTakePhoto = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      setError('Camera permission is required to capture receipts');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.8,
    });
    if (!result.canceled && result.assets.length > 0) {
      const uri = result.assets[0].uri;
      setImageUri(uri);
      setStep('review');
      setError(null);
      posthog.capture('receipt_photo_captured');
    }
  }, []);

  const handleRetake = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setImageUri(null);
    setStep('capture');
    setError(null);
    posthog.capture('receipt_retake');
  }, []);

  const handleCategorySelect = useCallback((cat: string) => {
    Haptics.selectionAsync();
    setCategory(cat);
    posthog.capture('category_selected', { category: cat });
  }, []);

  const handleFieldEdit = useCallback(
    (field: 'store' | 'total' | 'notes' | 'purchaseDate', value: string) => {
      posthog.capture('field_edited', { field });
      if (field === 'store') setStore(value);
      if (field === 'total') setTotal(sanitizeTotal(value));
      if (field === 'notes') setNotes(value);
      if (field === 'purchaseDate') setPurchaseDate(value);
    },
    []
  );

  const handleDateChange = useCallback(
    (_event: DateTimePickerEvent, selectedDate?: Date) => {
      if (Platform.OS === 'android') {
        setShowDatePicker(false);
      }
      if (selectedDate) {
        handleFieldEdit('purchaseDate', formatDate(selectedDate));
      }
    },
    [handleFieldEdit]
  );

  const handleSaveReceipt = useCallback(async () => {
    if (!store.trim()) {
      setError('Please enter a store name');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!total.trim() || isNaN(parseFloat(total))) {
      setError('Please enter a valid total amount');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!imageUri) {
      setError('Please take a photo of your receipt');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!user) {
      setError('You must be signed in to save receipts');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    setStep('saving');
    setError(null);
    setLoadingText('Uploading image...');

    try {
      const filename = `${Crypto.randomUUID()}.jpg`;
      const path = `${user.id}/${filename}`;

      const response = await fetch(imageUri);
      const blob = await response.blob();

      const { error: uploadError } = await supabase.storage
        .from('receipt_images')
        .upload(path, blob, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from('receipt_images')
        .getPublicUrl(path);

      const imageUrl = publicUrlData.publicUrl;
      const returnDeadline = addDays(purchaseDate, 30);

      const { error: insertError } = await supabase.from('receipts').insert({
        user_id: user.id,
        image_url: imageUrl,
        store_name: store.trim(),
        total: parseFloat(total),
        currency: 'USD',
        purchase_date: purchaseDate,
        category: category || null,
        return_deadline: returnDeadline,
        status: 'active',
        notes: notes.trim() || null,
      });

      if (insertError) throw insertError;

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      posthog.capture('receipt_saved', {
        store: store.trim(),
        total: parseFloat(total),
        category: category || 'none',
      });
      router.back();
    } catch {
      setError('Failed to save. Check your connection and try again.');
      setStep('review');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }, [store, total, imageUri, purchaseDate, category, notes, user, router]);

  const handleRetry = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    handleSaveReceipt();
  }, [handleSaveReceipt]);

  const handleUpsellCTA = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    posthog.capture('paywall_triggered', {
      reason: 'receipt_limit',
      screen: 'add',
    });
    router.push('/paywall');
  }, [router]);

  const returnDeadline = addDays(purchaseDate, 30);

  if (loading) {
    return (
      <View className="flex-1 bg-dsBackground items-center justify-center">
        <ActivityIndicator size="large" color={theme.palette.primary} accessibilityElementsHidden />
        <Text className="text-dsTextSecondary mt-4 text-base font-medium">
          Checking your vault...
        </Text>
      </View>
    );
  }

  if (isBlocked) {
    return (
      <Animated.View
        entering={FadeIn.duration(400)}
        className="flex-1 bg-dsBackground items-center justify-center px-8"
      >
        <Receipt size={64} color={theme.palette.primary} accessibilityElementsHidden />
        <Text className="text-dsText text-2xl font-bold mt-6 text-center">
          Receipt limit reached
        </Text>
        <Text className="text-dsTextSecondary text-base mt-3 text-center leading-5">
          Free accounts can store up to 5 active receipts. Upgrade to Stow Premium for unlimited
          receipts and advanced return tracking.
        </Text>
        <TouchableOpacity
          onPress={handleUpsellCTA}
          className="mt-8 bg-dsPrimary px-8 py-4 rounded-xl w-full items-center active:opacity-90"
          accessibilityLabel="Upgrade to premium"
          accessibilityRole="button"
        >
          <Crown size={18} color={theme.palette.textInverse} accessibilityElementsHidden />
          <Text className="text-dsTextInverse font-semibold text-base ml-2">
            Upgrade to Premium
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => router.back()}
          className="mt-4 py-3 px-6 rounded-xl active:bg-dsElevated"
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <Text className="text-dsTextSecondary font-medium text-base">Go Back</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  if (step === 'saving') {
    return (
      <View className="flex-1 bg-dsBackground/90 items-center justify-center z-50">
        <ActivityIndicator size="large" color={theme.palette.primary} accessibilityElementsHidden />
        <Animated.Text
          style={pulseStyle}
          className="text-dsText text-base font-medium mt-4"
        >
          {loadingText}
        </Animated.Text>
      </View>
    );
  }

  if (step === 'capture') {
    return (
      <Animated.View
        entering={FadeIn.duration(400)}
        className="flex-1 bg-dsBackground"
      >
        <View className="flex-1 items-center justify-center px-8">
          <Camera size={80} color={theme.palette.primary} accessibilityElementsHidden />
          <Text className="text-dsText text-2xl font-bold mt-6 text-center">
            Take a photo
          </Text>
          <Text className="text-dsTextSecondary text-base mt-3 text-center leading-5">
            Your receipt image is saved with every entry for easy reference
          </Text>
          <TouchableOpacity
            onPressIn={() => {
              takePhotoScale.value = withTiming(0.96, { duration: 100 });
            }}
            onPressOut={() => {
              takePhotoScale.value = withTiming(1, { duration: 100 });
            }}
            onPress={handleTakePhoto}
            activeOpacity={1}
            className="mt-10"
            accessibilityLabel="Take photo of receipt"
            accessibilityRole="button"
          >
            <Animated.View
              style={takePhotoButtonStyle}
              className={`${theme.button.primary} px-10 py-4 rounded-xl`}
            >
              <Text className="text-dsTextInverse font-semibold text-base">
                Take Photo
              </Text>
            </Animated.View>
          </TouchableOpacity>
        </View>
      </Animated.View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-dsBackground"
    >
      <Animated.View entering={FadeIn.duration(400)} className="flex-1">
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            paddingBottom: insets.bottom + 120,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="px-5 pt-4">
            <View className="relative rounded-xl overflow-hidden bg-dsSurface aspect-video">
              {imageUri && (
                <Image
                  source={{ uri: imageUri }}
                  className="w-full h-full"
                  resizeMode="cover"
                  accessibilityLabel="Receipt photo preview"
                />
              )}
              <TouchableOpacity
                onPress={handleRetake}
                className="absolute top-3 right-3 bg-dsBackground/80 px-3 py-1.5 rounded-lg flex-row items-center active:opacity-80"
                accessibilityLabel="Retake photo"
                accessibilityRole="button"
              >
                <RotateCcw
                  size={14}
                  color={theme.palette.textPrimary}
                  accessibilityElementsHidden
                />
                <Text className="text-dsText text-sm font-medium ml-1.5">Retake</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View className="px-5 mt-5 gap-4">
            <View>
              <View className="flex-row items-center mb-1.5">
                <Receipt
                  size={16}
                  color={theme.palette.textMuted}
                  accessibilityElementsHidden
                />
                <Text className="text-dsTextSecondary text-sm font-medium ml-2">
                  Store
                </Text>
              </View>
              <TextInput
                value={store}
                onChangeText={(text) => handleFieldEdit('store', text)}
                placeholder="e.g. Target, Best Buy"
                placeholderTextColor={theme.palette.textMuted}
                className={theme.input.default}
                accessibilityLabel="Store name input"
                accessibilityRole="text"
              />
            </View>

            <View>
              <View className="flex-row items-center mb-1.5">
                <DollarSign
                  size={16}
                  color={theme.palette.textMuted}
                  accessibilityElementsHidden
                />
                <Text className="text-dsTextSecondary text-sm font-medium ml-2">
                  Total
                </Text>
              </View>
              <View className={`${theme.input.default} flex-row items-center`}>
                <Text className="text-dsText text-base font-medium mr-1">$</Text>
                <TextInput
                  value={total}
                  onChangeText={(text) => handleFieldEdit('total', text)}
                  placeholder="0.00"
                  placeholderTextColor={theme.palette.textMuted}
                  keyboardType="decimal-pad"
                  className="flex-1 text-dsText text-base"
                  accessibilityLabel="Total amount input"
                  accessibilityRole="text"
                />
              </View>
            </View>

            <View>
              <View className="flex-row items-center mb-1.5">
                <Calendar
                  size={16}
                  color={theme.palette.textMuted}
                  accessibilityElementsHidden
                />
                <Text className="text-dsTextSecondary text-sm font-medium ml-2">
                  Purchase Date
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowDatePicker(true)}
                className={theme.input.default}
                accessibilityLabel="Select purchase date"
                accessibilityRole="button"
              >
                <Text className="text-dsText text-base">{purchaseDate}</Text>
              </TouchableOpacity>
              {showDatePicker && (
                <View className="mt-2 bg-dsSurface rounded-xl p-2 border border-dsBorder">
                  <DateTimePicker
                    value={new Date(purchaseDate)}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    onChange={handleDateChange}
                    maximumDate={new Date()}
                  />
                  {Platform.OS === 'ios' && (
                    <TouchableOpacity
                      onPress={() => setShowDatePicker(false)}
                      className="self-end px-4 py-2"
                      accessibilityLabel="Close date picker"
                      accessibilityRole="button"
                    >
                      <Text className="text-dsPrimary font-semibold text-sm">Done</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
              <Text className="text-dsTextMuted text-xs mt-1.5">
                Return deadline: {returnDeadline} (30 days from purchase)
              </Text>
            </View>

            <View>
              <View className="flex-row items-center mb-1.5">
                <Tag
                  size={16}
                  color={theme.palette.textMuted}
                  accessibilityElementsHidden
                />
                <Text className="text-dsTextSecondary text-sm font-medium ml-2">
                  Category
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-2">
                {CATEGORIES.map((cat) => {
                  const active = category === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => handleCategorySelect(cat)}
                      className={`${theme.button.chip} ${
                        active
                          ? 'bg-dsPrimary border-dsPrimary'
                          : 'bg-dsSurface border-dsBorder'
                      }`}
                      accessibilityLabel={`Select category ${cat}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        className={`text-sm font-medium ${
                          active ? 'text-dsTextInverse' : 'text-dsTextSecondary'
                        }`}
                      >
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View>
              <View className="flex-row items-center mb-1.5">
                <FileText
                  size={16}
                  color={theme.palette.textMuted}
                  accessibilityElementsHidden
                />
                <Text className="text-dsTextSecondary text-sm font-medium ml-2">
                  Notes
                </Text>
              </View>
              <TextInput
                value={notes}
                onChangeText={(text) => handleFieldEdit('notes', text)}
                placeholder="Item details, warranty info, etc."
                placeholderTextColor={theme.palette.textMuted}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                className={`${theme.input.default} min-h-[100px] pt-3`}
                accessibilityLabel="Notes input"
                accessibilityRole="text"
              />
            </View>

            {error && (
              <View className="flex-row items-center bg-dsDanger/10 rounded-xl p-3">
                <AlertTriangle
                  size={16}
                  color={theme.palette.danger}
                  accessibilityElementsHidden
                />
                <Text className="text-dsDanger text-sm font-medium ml-2 flex-1">
                  {error}
                </Text>
                <TouchableOpacity
                  onPress={handleRetry}
                  className="ml-2 px-3 py-1.5 bg-dsDanger rounded-lg active:opacity-90"
                  accessibilityLabel="Retry saving receipt"
                  accessibilityRole="button"
                >
                  <Text className="text-dsTextInverse text-sm font-semibold">
                    Retry
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>

        <View
          className="absolute left-0 right-0 bg-dsBackground/90 border-t border-dsBorder px-5 pt-3 pb-4"
          style={{ bottom: 0, paddingBottom: insets.bottom || 16 }}
        >
          <TouchableOpacity
            onPressIn={() => {
              saveButtonScale.value = withTiming(0.97, { duration: 100 });
            }}
            onPressOut={() => {
              saveButtonScale.value = withTiming(1, { duration: 100 });
            }}
            onPress={handleSaveReceipt}
            activeOpacity={1}
            accessibilityLabel="Save receipt"
            accessibilityRole="button"
          >
            <Animated.View
              style={saveButtonAnimatedStyle}
              className={`${theme.button.primary} w-full py-4 rounded-xl items-center`}
            >
              <Text className="text-dsTextInverse font-semibold text-base">
                Save Receipt
              </Text>
            </Animated.View>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}