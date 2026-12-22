import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as N from 'expo-notifications';

export const db = createClient('YOUR_SUPABASE_URL', 'YOUR_SUPABASE_ANON_KEY',
  { auth: { storage: AsyncStorage, persistSession: true, detectSessionInUrl: false } });

N.setNotificationHandler({ handleNotification: async () =>
  ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

// reminder 2 hours before each upcoming appointment, rebuilt on every refresh
export async function remind(list) {
  await N.setNotificationChannelAsync('r', { name: 'תזכורות', importance: N.AndroidImportance.HIGH });
  const { granted } = await N.requestPermissionsAsync();
  await N.cancelAllScheduledNotificationsAsync();
  if (!granted) return;
  for (const a of list) {
    const date = new Date(new Date(a.starts_at) - 2 * 3600e3);
    if (date > new Date()) await N.scheduleNotificationAsync({
      content: { title: 'תזכורת לתור', body: `${a.service} בעוד שעתיים` },
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date, channelId: 'r' } });
  }
}
