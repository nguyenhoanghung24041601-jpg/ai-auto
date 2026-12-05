import { useState } from 'react';
import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { MiniPlayerBar } from '../../src/components/MiniPlayerBar';
import { QueueSheetModal } from '../../src/components/QueueSheetModal';
import { useAppStore } from '../../src/store/useAppStore';
import { getTheme } from '../../src/theme/theme';

export default function TabsLayout() {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const [queueOpen, setQueueOpen] = useState(false);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <View style={styles.content}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: theme.accent,
            tabBarInactiveTintColor: theme.textMuted,
            tabBarStyle: {
              backgroundColor: theme.tabBarBg,
              borderTopColor: theme.border,
              height: 60,
              paddingBottom: 6,
              paddingTop: 4,
            },
            tabBarLabelStyle: {
              fontSize: 11,
              fontWeight: '600',
            },
          }}
        >
          <Tabs.Screen
            name="index"
            options={{
              title: 'Khám phá',
              tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>♫</Text>,
            }}
          />
          <Tabs.Screen
            name="search"
            options={{
              title: 'Tìm kiếm',
              tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⌕</Text>,
            }}
          />
          <Tabs.Screen
            name="library"
            options={{
              title: 'Thư viện',
              tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>♥</Text>,
            }}
          />
          <Tabs.Screen
            name="settings"
            options={{
              title: 'Cài đặt',
              tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⚙</Text>,
            }}
          />
        </Tabs>
      </View>

      <View style={styles.miniDock} pointerEvents="box-none">
        <MiniPlayerBar onOpenQueue={() => setQueueOpen(true)} />
      </View>

      <QueueSheetModal visible={queueOpen} onClose={() => setQueueOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  miniDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 60,
  },
});
