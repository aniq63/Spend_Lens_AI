import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/constants/theme';

export type TabKey = 'home' | 'transactions' | 'insights' | 'profile';

interface TabItem {
  key: TabKey;
  label: string;
  href: '/home' | '/transactions' | '/insights' | '/profile';
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}

const TAB_ITEMS: TabItem[] = [
  { key: 'home', label: 'Home', href: '/home', icon: 'home-outline', activeIcon: 'home' },
  {
    key: 'transactions',
    label: 'Transactions',
    href: '/transactions',
    icon: 'receipt-outline',
    activeIcon: 'receipt',
  },
  {
    key: 'insights',
    label: 'Insights',
    href: '/insights',
    icon: 'pie-chart-outline',
    activeIcon: 'pie-chart',
  },
  {
    key: 'profile',
    label: 'Profile',
    href: '/profile',
    icon: 'person-outline',
    activeIcon: 'person',
  },
];

interface AppTabBarProps {
  active: TabKey;
}

export function AppTabBar({ active }: AppTabBarProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const renderTab = (item: TabItem) => {
    const isActive = item.key === active;

    return (
      <Pressable
        key={item.key}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: isActive }}
        onPress={() => {
          if (!isActive) {
            router.replace(item.href);
          }
        }}
        style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
      >
        <Ionicons
          name={isActive ? item.activeIcon : item.icon}
          size={22}
          color={isActive ? colors.deepNavy : colors.textSecondary}
        />
        <Text
          style={[styles.tabLabel, isActive && styles.tabLabelActive]}
          numberOfLines={1}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.wrapper, { paddingBottom: Math.max(insets.bottom, 8) }]}
    >
      <View pointerEvents="none" style={styles.barBackground} />

      <View style={styles.row}>
        {renderTab(TAB_ITEMS[0])}
        {renderTab(TAB_ITEMS[1])}

        <View style={styles.addSlot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add Expense"
            onPress={() => router.push('/add-expense')}
            style={({ pressed }) => [
              styles.addButton,
              pressed && styles.addButtonPressed,
            ]}
          >
            <Ionicons name="add" size={28} color={colors.textPrimary} />
          </Pressable>
        </View>

        {renderTab(TAB_ITEMS[2])}
        {renderTab(TAB_ITEMS[3])}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    backgroundColor: 'transparent',
  },
  barBackground: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    height: 56,
  },
  tab: {
    flex: 1,
    minWidth: 56,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabPressed: {
    opacity: 0.65,
  },
  tabLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: colors.deepNavy,
  },
  addSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  addButton: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.warmGold,
    borderWidth: 4,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.textPrimary,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  addButtonPressed: {
    backgroundColor: colors.warmGoldPressed,
    transform: [{ scale: 0.96 }],
  },
});
