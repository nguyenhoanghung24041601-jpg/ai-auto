import { useState } from 'react';
import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FloatingTabBar } from '../../src/components/FloatingTabBar';
import { MiniPlayerBar } from '../../src/components/MiniPlayerBar';
import { QueueSheetModal } from '../../src/components/QueueSheetModal';
import { useAppStore } from '../../src/store/useAppStore';
import { getMiniPlayerBottom, getTheme } from '../../src/theme/theme';

export default function TabsLayout() {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const insets = useSafeAreaInsets();
  const [queueOpen, setQueueOpen] = useState(false);

  const miniPlayerBottom = getMiniPlayerBottom(insets.bottom);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <View style={styles.content}>
        <Tabs
          tabBar={(props) => <FloatingTabBar {...props} />}
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: theme.bg },
          }}
        >
          <Tabs.Screen name="index" options={{ title: 'Khám phá' }} />
          <Tabs.Screen name="search" options={{ title: 'Tìm kiếm' }} />
          <Tabs.Screen name="library" options={{ title: 'Thư viện' }} />
          <Tabs.Screen name="settings" options={{ title: 'Cài đặt' }} />
        </Tabs>
      </View>

      <View
        style={[styles.miniDock, { bottom: miniPlayerBottom }]}
        pointerEvents="box-none"
      >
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
    left: 16,
    right: 16,
    zIndex: 25,
  },
});
