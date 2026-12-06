import type { ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import { Compass, Library, Search, Settings } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import {
  FLOATING_TAB_HEIGHT,
  FLOATING_TAB_HORIZONTAL_MARGIN,
  getFloatingTabBottom,
  getTheme,
} from '../theme/theme';

type FloatingTabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>['tabBar']>
>[0];

function renderTabIcon(
  routeName: string,
  color: string,
  isFocused: boolean
) {
  const size = 22;
  const strokeWidth = isFocused ? 2.1 : 1.75;

  switch (routeName) {
    case 'index':
      return <Compass size={size} color={color} strokeWidth={strokeWidth} />;
    case 'search':
      return <Search size={size} color={color} strokeWidth={strokeWidth} />;
    case 'library':
      return <Library size={size} color={color} strokeWidth={strokeWidth} />;
    case 'settings':
      return <Settings size={size} color={color} strokeWidth={strokeWidth} />;
    default:
      return <Compass size={size} color={color} strokeWidth={strokeWidth} />;
  }
}

export function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets: tabInsets,
}: FloatingTabBarProps) {
  const safeInsets = useSafeAreaInsets();
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const isDark = theme.mode === 'dark';
  const bottomOffset = getFloatingTabBottom(
    Math.max(tabInsets.bottom, safeInsets.bottom)
  );

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outerDock,
        {
          bottom: bottomOffset,
          left: FLOATING_TAB_HORIZONTAL_MARGIN,
          right: FLOATING_TAB_HORIZONTAL_MARGIN,
        },
      ]}
    >
      <View
        style={[
          styles.shadowShell,
          {
            shadowColor: theme.shadowColor,
            shadowOpacity: isDark ? 0.45 : 0.14,
          },
        ]}
      >
        <View
          style={[
            styles.capsule,
            {
              borderColor: theme.tabBarBorder,
            },
          ]}
        >
          <BlurView
            intensity={isDark ? 65 : 82}
            tint={theme.blurTint}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: theme.tabBarBg },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.specularTop,
              {
                backgroundColor: isDark
                  ? 'rgba(255, 255, 255, 0.10)'
                  : 'rgba(255, 255, 255, 0.75)',
              },
            ]}
          />

          <View style={styles.row}>
            {state.routes.map((route, index) => {
              const descriptor = descriptors[route.key];
              const options = descriptor?.options;
              const isFocused = state.index === index;
              const label =
                typeof options?.title === 'string'
                  ? options.title
                  : route.name;

              const onPress = () => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });

                if (!isFocused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              };

              const onLongPress = () => {
                emitter.emit({
                  type: 'tabLongPress',
                  target: route.key,
                });
              };

              const iconColor = isFocused ? theme.accent : theme.textSecondary;

              return (
                <Pressable
                  key={route.key}
                  onPress={onPress}
                  onLongPress={onLongPress}
                  accessibilityRole="tab"
                  accessibilityState={isFocused ? { selected: true } : {}}
                  accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
                  style={({ pressed }) => [
                    styles.tabButton,
                    isFocused && {
                      backgroundColor: theme.tabBarActivePill,
                      borderColor: theme.accentBorder,
                      borderWidth: StyleSheet.hairlineWidth,
                    },
                    pressed && styles.tabPressed,
                  ]}
                >
                  {renderTabIcon(route.name, iconColor, isFocused)}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerDock: {
    position: 'absolute',
    zIndex: 30,
  },
  shadowShell: {
    borderRadius: FLOATING_TAB_HEIGHT / 2,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 20,
    elevation: Platform.OS === 'android' ? 10 : 0,
  },
  capsule: {
    height: FLOATING_TAB_HEIGHT,
    borderRadius: FLOATING_TAB_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  specularTop: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: StyleSheet.hairlineWidth,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    height: FLOATING_TAB_HEIGHT - 10,
    borderRadius: (FLOATING_TAB_HEIGHT - 10) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.95 }],
  },
});
