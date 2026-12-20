import React from 'react';
import { Platform, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SymbolView, type SFSymbol } from 'expo-symbols';

export type AppIconName =
  | 'library'
  | 'setlist'
  | 'settings'
  | 'plus'
  | 'play'
  | 'pause'
  | 'stop'
  | 'restart'
  | 'more'
  | 'back'
  | 'chevronRight'
  | 'chevronDown'
  | 'close'
  | 'search'
  | 'camera'
  | 'folder'
  | 'share'
  | 'duplicate'
  | 'trash'
  | 'undo'
  | 'musicNote'
  | 'musicNotes'
  | 'lyrics'
  | 'chords'
  | 'symbols'
  | 'stage'
  | 'tune'
  | 'scroll'
  | 'display'
  | 'metronome'
  | 'timer'
  | 'repeat'
  | 'ribbon'
  | 'page'
  | 'volume'
  | 'volumeMute'
  | 'check'
  | 'sparkles'
  | 'info'
  | 'edit'
  | 'minus'
  | 'arrowUp'
  | 'arrowDown'
  | 'download'
  | 'sliders'
  | 'grid'
  | 'star'
  | 'starFilled'
  | 'redo'
  | 'book'
  | 'ear'
  | 'flame'
  | 'sort'
  | 'backup'
  | 'handTap';

type IconSpec = {
  sf: SFSymbol;
  ion: keyof typeof Ionicons.glyphMap;
};

const ICON_MAP: Record<AppIconName, IconSpec> = {
  library: { sf: 'music.note.house', ion: 'library-outline' },
  setlist: { sf: 'music.note.list', ion: 'list-outline' },
  settings: { sf: 'gearshape', ion: 'settings-outline' },
  plus: { sf: 'plus', ion: 'add' },
  play: { sf: 'play.fill', ion: 'play' },
  pause: { sf: 'pause.fill', ion: 'pause' },
  stop: { sf: 'stop.fill', ion: 'stop' },
  restart: { sf: 'backward.end.fill', ion: 'play-skip-back' },
  more: { sf: 'ellipsis.circle', ion: 'ellipsis-horizontal-circle-outline' },
  back: { sf: 'chevron.backward', ion: 'chevron-back' },
  chevronRight: { sf: 'chevron.forward', ion: 'chevron-forward' },
  chevronDown: { sf: 'chevron.down', ion: 'chevron-down' },
  close: { sf: 'xmark', ion: 'close' },
  search: { sf: 'magnifyingglass', ion: 'search' },
  camera: { sf: 'camera', ion: 'camera-outline' },
  folder: { sf: 'folder', ion: 'folder-open-outline' },
  share: { sf: 'square.and.arrow.up', ion: 'share-outline' },
  duplicate: { sf: 'doc.on.doc', ion: 'copy-outline' },
  trash: { sf: 'trash', ion: 'trash-outline' },
  undo: { sf: 'arrow.uturn.backward', ion: 'arrow-undo-outline' },
  musicNote: { sf: 'music.note', ion: 'musical-note-outline' },
  musicNotes: { sf: 'music.note.list', ion: 'musical-notes-outline' },
  lyrics: { sf: 'text.quote', ion: 'text-outline' },
  chords: { sf: 'guitars', ion: 'apps-outline' },
  symbols: { sf: 'sparkles', ion: 'options-outline' },
  stage: { sf: 'play.rectangle.fill', ion: 'easel-outline' },
  tune: { sf: 'tuningfork', ion: 'swap-vertical-outline' },
  scroll: { sf: 'arrow.down.circle', ion: 'arrow-down-circle-outline' },
  display: { sf: 'textformat.size', ion: 'eye-outline' },
  metronome: { sf: 'metronome', ion: 'stopwatch-outline' },
  timer: { sf: 'timer', ion: 'timer-outline' },
  repeat: { sf: 'repeat', ion: 'repeat-outline' },
  ribbon: { sf: 'waveform', ion: 'pulse-outline' },
  page: { sf: 'doc.plaintext', ion: 'document-text-outline' },
  volume: { sf: 'speaker.wave.2', ion: 'volume-medium-outline' },
  volumeMute: { sf: 'speaker.slash', ion: 'volume-mute-outline' },
  check: { sf: 'checkmark', ion: 'checkmark' },
  sparkles: { sf: 'wand.and.stars', ion: 'sparkles-outline' },
  info: { sf: 'info.circle', ion: 'information-circle-outline' },
  edit: { sf: 'pencil', ion: 'create-outline' },
  minus: { sf: 'minus', ion: 'remove' },
  arrowUp: { sf: 'arrow.up', ion: 'arrow-up' },
  arrowDown: { sf: 'arrow.down', ion: 'arrow-down' },
  download: { sf: 'arrow.down.circle', ion: 'cloud-download-outline' },
  sliders: { sf: 'slider.horizontal.3', ion: 'options-outline' },
  grid: { sf: 'square.grid.2x2', ion: 'grid-outline' },
  star: { sf: 'star', ion: 'star-outline' },
  starFilled: { sf: 'star.fill', ion: 'star' },
  redo: { sf: 'arrow.uturn.forward', ion: 'arrow-redo-outline' },
  book: { sf: 'book.pages', ion: 'book-outline' },
  ear: { sf: 'ear.and.waveform', ion: 'headset-outline' },
  flame: { sf: 'flame.fill', ion: 'flame' },
  sort: { sf: 'arrow.up.arrow.down', ion: 'swap-vertical-outline' },
  backup: { sf: 'externaldrive.badge.icloud', ion: 'archive-outline' },
  handTap: { sf: 'hand.tap', ion: 'finger-print-outline' },
};

export function AppIcon({
  name,
  size = 20,
  color,
  weight = 'regular',
  style,
}: {
  name: AppIconName;
  size?: number;
  color: string;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
  style?: StyleProp<ViewStyle>;
}) {
  const spec = ICON_MAP[name];
  if (Platform.OS === 'ios') {
    return (
      <SymbolView
        name={spec.sf}
        size={size}
        tintColor={color}
        weight={weight}
        resizeMode="scaleAspectFit"
        style={[{ width: size, height: size }, style]}
        fallback={<Ionicons name={spec.ion} size={size} color={color} />}
      />
    );
  }
  return <Ionicons name={spec.ion} size={size} color={color} />;
}
