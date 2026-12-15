import { ComponentRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, Music2 } from 'lucide-react-native';
import {
  Animated,
  Easing,
  Image,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PlayableTrack } from '../core/player';
import { useAppStore } from '../store/useAppStore';
import { formatDuration, getTheme } from '../theme/theme';
import { useTrackCover } from './useTrackCover';

export const REORDER_ROW_HEIGHT = 68;
const EDGE_SCROLL_ZONE_PX = 72;
const MAX_EDGE_SCROLL_STEP_PX = 10;

interface ReorderableTrackListProps {
  readonly tracks: readonly PlayableTrack[];
  readonly currentTrackId: string | null;
  readonly bottomInset: number;
  readonly onReorder: (fromIndex: number, toIndex: number) => void;
}

interface RowProps {
  readonly track: PlayableTrack;
  readonly index: number;
  readonly isActive: boolean;
  readonly isDragging: boolean;
  readonly shiftAnim: Animated.Value;
  readonly dragY: Animated.Value;
  readonly dragScale: Animated.Value;
  readonly onStartDrag: (index: number) => void;
  readonly onMoveDrag: (dy: number, moveY: number) => void;
  readonly onEndDrag: () => void;
}

const ReorderableRow = memo(function ReorderableRow({
  track,
  index,
  isActive,
  isDragging,
  shiftAnim,
  dragY,
  dragScale,
  onStartDrag,
  onMoveDrag,
  onEndDrag,
}: RowProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const coverUri = useTrackCover(track);
  const hasDuration = typeof track.durationSec === 'number' && track.durationSec > 0;

  const indexRef = useRef(index);
  indexRef.current = index;
  const callbacksRef = useRef({ onStartDrag, onMoveDrag, onEndDrag });
  callbacksRef.current = { onStartDrag, onMoveDrag, onEndDrag };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          callbacksRef.current.onStartDrag(indexRef.current);
        },
        onPanResponderMove: (_, gestureState) => {
          callbacksRef.current.onMoveDrag(gestureState.dy, gestureState.moveY);
        },
        onPanResponderRelease: () => {
          callbacksRef.current.onEndDrag();
        },
        onPanResponderTerminate: () => {
          callbacksRef.current.onEndDrag();
        },
      }),
    []
  );

  const animatedStyle = isDragging
    ? {
        zIndex: 20,
        elevation: 6,
        transform: [{ translateY: dragY }, { scale: dragScale }],
        backgroundColor: theme.surfaceElevated,
        borderColor: theme.accentBorder,
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.24,
        shadowRadius: 14,
      }
    : {
        zIndex: 1,
        transform: [{ translateY: shiftAnim }],
        borderBottomColor: theme.border,
        borderBottomWidth: StyleSheet.hairlineWidth,
      };

  return (
    <Animated.View style={[styles.row, animatedStyle]}>
      <View style={styles.indexBox}>
        <Text
          style={[
            styles.indexText,
            { color: isActive ? theme.accent : theme.textMuted },
          ]}
        >
          {index + 1}
        </Text>
      </View>

      {coverUri ? (
        <Image
          source={{ uri: coverUri }}
          style={[styles.cover, { borderColor: theme.border }]}
        />
      ) : (
        <View
          style={[
            styles.coverPlaceholder,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
          ]}
        >
          <Music2
            size={18}
            color={isActive ? theme.accent : theme.textMuted}
            strokeWidth={1.6}
          />
        </View>
      )}

      <View style={styles.meta}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: isActive ? theme.accent : theme.text }]}
        >
          {track.name}
        </Text>
        <View style={styles.subRow}>
          <View style={[styles.tag, { backgroundColor: theme.surfaceElevated }]}>
            <Text style={[styles.tagText, { color: theme.textSecondary }]}>
              {track.source.toUpperCase()}
            </Text>
          </View>
          <Text numberOfLines={1} style={[styles.singer, { color: theme.textSecondary }]}>
            {track.singer || 'Unknown'}
            {hasDuration ? ` · ${formatDuration(track.durationSec)}` : ''}
          </Text>
        </View>
      </View>

      <View
        {...panResponder.panHandlers}
        style={styles.dragHandle}
        accessibilityLabel="Kéo để sắp xếp"
      >
        <GripVertical
          size={20}
          color={isDragging ? theme.accent : theme.textMuted}
          strokeWidth={1.85}
        />
      </View>
    </Animated.View>
  );
});

export function ReorderableTrackList({
  tracks,
  currentTrackId,
  bottomInset,
  onReorder,
}: ReorderableTrackListProps) {
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const containerViewRef = useRef<ComponentRef<typeof View> | null>(null);

  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  const dragY = useRef(new Animated.Value(0)).current;
  const dragScale = useRef(new Animated.Value(1)).current;
  const shiftAnimsRef = useRef<Map<string, Animated.Value>>(new Map());

  const scrollOffsetRef = useRef(0);
  const containerHeightRef = useRef(0);
  const containerTopRef = useRef(0);
  const contentHeightRef = useRef(0);

  const activeDragRef = useRef<{
    fromIndex: number;
    targetIndex: number;
    startScrollOffset: number;
    lastDy: number;
    lastMoveY: number;
    rafId: number | null;
    settling: boolean;
  } | null>(null);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const getShiftAnim = useCallback((key: string): Animated.Value => {
    let val = shiftAnimsRef.current.get(key);
    if (!val) {
      val = new Animated.Value(0);
      shiftAnimsRef.current.set(key, val);
    }
    return val;
  }, []);

  // Prune shift animations for tracks that are no longer in the list
  useEffect(() => {
    const activeKeys = new Set(tracks.map((t, idx) => `${t.id}_${idx}`));
    for (const key of shiftAnimsRef.current.keys()) {
      if (!activeKeys.has(key)) {
        shiftAnimsRef.current.delete(key);
      }
    }
  }, [tracks]);

  const animateNeighborsToTarget = useCallback(
    (fromIndex: number, targetIndex: number) => {
      const list = tracksRef.current;
      for (let i = 0; i < list.length; i += 1) {
        if (i === fromIndex) continue;
        let offset = 0;
        if (targetIndex > fromIndex && i > fromIndex && i <= targetIndex) {
          offset = -REORDER_ROW_HEIGHT;
        } else if (targetIndex < fromIndex && i >= targetIndex && i < fromIndex) {
          offset = REORDER_ROW_HEIGHT;
        }
        const key = `${list[i].id}_${i}`;
        const anim = getShiftAnim(key);
        Animated.timing(anim, {
          toValue: offset,
          duration: 140,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      }
    },
    [getShiftAnim]
  );

  const updateDragPosition = useCallback(
    (dy: number) => {
      const active = activeDragRef.current;
      if (!active || active.settling) return;
      const listLen = tracksRef.current.length;
      const scrollDelta = scrollOffsetRef.current - active.startScrollOffset;
      const totalDy = dy + scrollDelta;
      dragY.setValue(totalDy);

      const rawTarget = Math.round(
        (active.fromIndex * REORDER_ROW_HEIGHT + totalDy) / REORDER_ROW_HEIGHT
      );
      const nextTarget = Math.max(0, Math.min(listLen - 1, rawTarget));
      if (nextTarget !== active.targetIndex) {
        active.targetIndex = nextTarget;
        animateNeighborsToTarget(active.fromIndex, nextTarget);
      }
    },
    [animateNeighborsToTarget, dragY]
  );

  const stopAutoScrollLoop = useCallback(() => {
    const active = activeDragRef.current;
    if (active && active.rafId !== null) {
      cancelAnimationFrame(active.rafId);
      active.rafId = null;
    }
  }, []);

  const runAutoScrollStep = useCallback(() => {
    const active = activeDragRef.current;
    if (!active || active.settling) return;

    const top = containerTopRef.current;
    const height = containerHeightRef.current;
    const moveY = active.lastMoveY;

    if (height > 0 && moveY > 0) {
      const distTop = moveY - top;
      const distBottom = top + height - moveY;
      let step = 0;

      if (distTop < EDGE_SCROLL_ZONE_PX) {
        const ratio = Math.max(0, Math.min(1, (EDGE_SCROLL_ZONE_PX - distTop) / EDGE_SCROLL_ZONE_PX));
        step = -Math.ceil(ratio * MAX_EDGE_SCROLL_STEP_PX);
      } else if (distBottom < EDGE_SCROLL_ZONE_PX) {
        const ratio = Math.max(
          0,
          Math.min(1, (EDGE_SCROLL_ZONE_PX - distBottom) / EDGE_SCROLL_ZONE_PX)
        );
        step = Math.ceil(ratio * MAX_EDGE_SCROLL_STEP_PX);
      }

      if (step !== 0) {
        const maxScroll = Math.max(0, contentHeightRef.current - height);
        const nextScroll = Math.max(
          0,
          Math.min(maxScroll, scrollOffsetRef.current + step)
        );
        if (nextScroll !== scrollOffsetRef.current) {
          scrollOffsetRef.current = nextScroll;
          scrollViewRef.current?.scrollTo({ y: nextScroll, animated: false });
          updateDragPosition(active.lastDy);
        }
      }
    }

    active.rafId = requestAnimationFrame(runAutoScrollStep);
  }, [updateDragPosition]);

  const handleStartDrag = useCallback(
    (index: number) => {
      if (activeDragRef.current) return;
      containerViewRef.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        containerTopRef.current = y;
        if (h > 0) containerHeightRef.current = h;
      });

      dragY.setValue(0);
      Animated.timing(dragScale, {
        toValue: 1.02,
        duration: 120,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();

      activeDragRef.current = {
        fromIndex: index,
        targetIndex: index,
        startScrollOffset: scrollOffsetRef.current,
        lastDy: 0,
        lastMoveY: 0,
        rafId: null,
        settling: false,
      };
      setDraggingIndex(index);
    },
    [dragScale, dragY]
  );

  const handleMoveDrag = useCallback(
    (dy: number, moveY: number) => {
      const active = activeDragRef.current;
      if (!active || active.settling) return;
      active.lastDy = dy;
      active.lastMoveY = moveY;
      updateDragPosition(dy);

      const top = containerTopRef.current;
      const height = containerHeightRef.current;
      const nearEdge =
        height > 0 &&
        moveY > 0 &&
        (moveY - top < EDGE_SCROLL_ZONE_PX || top + height - moveY < EDGE_SCROLL_ZONE_PX);

      if (nearEdge && active.rafId === null) {
        active.rafId = requestAnimationFrame(runAutoScrollStep);
      } else if (!nearEdge && active.rafId !== null) {
        cancelAnimationFrame(active.rafId);
        active.rafId = null;
      }
    },
    [runAutoScrollStep, updateDragPosition]
  );

  const handleEndDrag = useCallback(() => {
    const active = activeDragRef.current;
    if (!active || active.settling) return;
    active.settling = true;
    stopAutoScrollLoop();

    const { fromIndex, targetIndex } = active;
    const destY = (targetIndex - fromIndex) * REORDER_ROW_HEIGHT;

    Animated.parallel([
      Animated.timing(dragY, {
        toValue: destY,
        duration: 110,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(dragScale, {
        toValue: 1,
        duration: 110,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      for (const anim of shiftAnimsRef.current.values()) {
        anim.setValue(0);
      }
      dragY.setValue(0);
      dragScale.setValue(1);
      activeDragRef.current = null;
      setDraggingIndex(null);
      if (fromIndex !== targetIndex) {
        onReorderRef.current(fromIndex, targetIndex);
      }
    });
  }, [dragScale, dragY, stopAutoScrollLoop]);

  useEffect(() => {
    return () => {
      stopAutoScrollLoop();
    };
  }, [stopAutoScrollLoop]);

  return (
    <View
      ref={containerViewRef}
      style={styles.container}
      onLayout={(e) => {
        containerHeightRef.current = e.nativeEvent.layout.height;
      }}
    >
      <ScrollView
        ref={scrollViewRef}
        scrollEnabled={draggingIndex === null}
        scrollEventThrottle={16}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        onContentSizeChange={(_w, h) => {
          contentHeightRef.current = h;
        }}
        contentContainerStyle={{ paddingBottom: bottomInset }}
      >
        {tracks.map((track, idx) => {
          const key = `${track.id}_${idx}`;
          return (
            <ReorderableRow
              key={key}
              track={track}
              index={idx}
              isActive={currentTrackId === track.id}
              isDragging={draggingIndex === idx}
              shiftAnim={getShiftAnim(key)}
              dragY={dragY}
              dragScale={dragScale}
              onStartDrag={handleStartDrag}
              onMoveDrag={handleMoveDrag}
              onEndDrag={handleEndDrag}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  row: {
    height: REORDER_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 8,
  },
  indexBox: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  indexText: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  cover: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: 12,
  },
  coverPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    marginRight: 4,
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 20,
    marginBottom: 4,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tag: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  tagText: {
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 13,
  },
  singer: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  dragHandle: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
