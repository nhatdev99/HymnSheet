import AsyncStorage from '@react-native-async-storage/async-storage';
import { BeVietnamPro_400Regular } from '@expo-google-fonts/be-vietnam-pro/400Regular';
import { BeVietnamPro_600SemiBold } from '@expo-google-fonts/be-vietnam-pro/600SemiBold';
import { Lora_500Medium } from '@expo-google-fonts/lora/500Medium';
import { useFonts } from 'expo-font';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StatusBar, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Staff } from './Staff';
import { styles } from './styles';
import { palette } from './theme';
import {
  createScore, Duration, DURATIONS, Entry, fitsMeasure, HIGHEST_PITCH, measureLength,
  Meter, pitchName, readScores, Score,
} from './score';

const STORAGE_KEY = 'hymnsheet:scores:v1';
const PITCHES = Array.from({ length: HIGHEST_PITCH + 1 }, (_, index) => index);

type ButtonProps = {
  label: string;
  onPress: () => void;
  selected?: boolean;
  tone?: 'gold' | 'primary' | 'ghost';
  accessibilityLabel?: string;
  danger?: boolean;
};

function Button({ label, onPress, selected, tone, danger, accessibilityLabel }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, tone === 'ghost' && styles.buttonGhost,
        selected && styles.buttonActive, tone === 'gold' && styles.buttonGold,
        tone === 'primary' && styles.buttonPrimary, pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonText, selected && styles.buttonTextActive, tone === 'primary' && styles.buttonTextPrimary, danger && styles.danger]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" />
        <Workspace />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Workspace() {
  const [fontReady, fontError] = useFonts({
    Bravura: require('../assets/Bravura.otf'),
    BeVietnamRegular: BeVietnamPro_400Regular,
    BeVietnamSemiBold: BeVietnamPro_600SemiBold,
    LoraMedium: Lora_500Medium,
  });
  const [scores, setScores] = useState<Score[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  const [writeAttempt, setWriteAttempt] = useState(0);
  const [saveStatus, setSaveStatus] = useState('Đã lưu trên thiết bị');
  const writeQueue = useRef(Promise.resolve());
  const loadedScores = useRef<Score[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const score = scores?.find(item => item.id === activeId);

  useEffect(() => {
    let active = true;
    setLoadError(false);
    AsyncStorage.getItem(STORAGE_KEY)
      .then(readScores)
      .then(result => {
        if (active) {
          loadedScores.current = result;
          setScores(result);
        }
      })
      .catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [readAttempt]);

  useEffect(() => {
    if (!scores || scores === loadedScores.current) return;
    let active = true;
    setSaveStatus('Đang lưu…');
    const data = JSON.stringify(scores);
    writeQueue.current = writeQueue.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY, data))
      .then(
        () => { if (active) setSaveStatus('Đã lưu trên thiết bị'); },
        () => { if (active) setSaveStatus('Lưu thất bại'); },
      );
    return () => { active = false; };
  }, [scores, writeAttempt]);

  function addScore() {
    const next = createScore();
    setScores(previous => [next, ...(previous ?? [])]);
    setActiveId(next.id);
  }

  function updateScore(next: Score) {
    setScores(previous => previous?.map(item => item.id === next.id ? next : item) ?? null);
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>
      <View style={styles.page}>
        <View style={styles.header}>
          <View style={styles.identity}>
            <View style={styles.logo}><Text style={styles.logoText}>{'\uE1D7'}</Text></View>
            <Text style={styles.brand}>HymnSheet</Text>
          </View>
          {score && <Button label="‹ Thư viện" tone="ghost" onPress={() => setActiveId(null)} />}
        </View>
        {scores && (score || saveStatus === 'Lưu thất bại') && (
          <View style={styles.statusBar}>
            <View style={[styles.statusDot, saveStatus === 'Đang lưu…' && styles.statusPending, saveStatus === 'Lưu thất bại' && styles.statusError]} />
            <Text accessibilityLiveRegion="polite" style={styles.meta}>{saveStatus}</Text>
            {saveStatus === 'Lưu thất bại' && (
              <Button label="Thử lưu lại" onPress={() => setWriteAttempt(attempt => attempt + 1)} />
            )}
          </View>
        )}

        {fontError || loadError ? (
          <View style={styles.card}>
            <Text style={styles.message}>
              {fontError ? 'Không tải được phông ký hiệu âm nhạc.' : 'Không đọc được thư viện trên thiết bị.'}
            </Text>
            {loadError && <Button label="Thử đọc lại" onPress={() => setReadAttempt(attempt => attempt + 1)} />}
          </View>
        ) : !fontReady || scores === null ? (
          <ActivityIndicator color={palette.accent} accessibilityLabel="Đang tải thư viện" />
        ) : score ? (
          <Editor key={score.id} score={score} onChange={updateScore} />
        ) : (
          <Library scores={scores} onAdd={addScore} onOpen={setActiveId} />
        )}
      </View>
    </ScrollView>
  );
}

function Library({ scores, onAdd, onOpen }: {
  scores: Score[];
  onAdd: () => void;
  onOpen: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 760;

  return (
    <>
      <View style={[styles.hero, wide && styles.heroWide]}>
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.heroArt, wide && styles.heroArtWide]}>
          <View style={styles.orbit} />
          <View style={styles.orbitInner} />
          {[0, 1, 2, 3, 4].map(line => (
            <View key={line} style={[styles.heroStaff, { top: 159 + 18 * line }]} />
          ))}
          <Text style={styles.heroClef}>{'\uE050'}</Text>
          <Text style={[styles.heroNote, { left: 175, top: 179 }]}>{'\uE1D5'}</Text>
          <Text style={[styles.heroNote, { left: 241, top: 156 }]}>{'\uE1D7'}</Text>
          <Text style={[styles.heroNote, { left: 309, top: 131 }]}>{'\uE1D5'}</Text>
          <Text style={[styles.heroNote, { left: 373, top: 119 }]}>{'\uE1D3'}</Text>
        </View>
        <View style={[styles.heroContent, wide && styles.heroContentWide]}>
          <Text accessibilityRole="header" style={[styles.title, wide && styles.titleWide]}>
            Soạn bản nhạc
          </Text>
          <Text style={styles.heroDescription}>
            Viết giai điệu trên khuông nhạc và lưu bản nháp ngay trên thiết bị.
          </Text>
          <Button label="+ Tạo bản nhạc" onPress={onAdd} tone="gold" />
        </View>
      </View>

      <View style={styles.library}>
        <View style={styles.panelHeader}>
          <Text accessibilityRole="header" style={styles.libraryHeading}>Thư viện</Text>
          <Text style={styles.meta}>{scores.length} bản nhạc</Text>
        </View>
        {scores.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.meta}>Bản nhạc bạn tạo sẽ xuất hiện ở đây.</Text>
          </View>
        ) : (
          <View style={styles.libraryList}>
            {scores.map(item => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => onOpen(item.id)}
                style={({ pressed }) => [
                  styles.libraryItem, wide && styles.libraryItemWide, pressed && styles.pressed,
                ]}
              >
                <View style={styles.libraryIcon}>
                  <Text accessible={false} style={styles.libraryIconText}>{'\uE1D7'}</Text>
                </View>
                <View style={styles.libraryText}>
                  <Text numberOfLines={2} style={styles.sectionTitle}>
                    {item.title.trim() || 'Bản nhạc chưa đặt tên'}
                  </Text>
                  <Text style={styles.meta}>Nhịp {item.meter}/4 · {item.measures.length} ô nhịp</Text>
                </View>
                <Text accessible={false} style={styles.chevron}>›</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </>
  );
}

function Editor({ score, onChange }: { score: Score; onChange: (score: Score) => void }) {
  const { width } = useWindowDimensions();
  const wide = width >= 850;
  const [overview, setOverview] = useState(false);
  const [duration, setDuration] = useState<Duration>(4);
  const [measureIndex, setMeasureIndex] = useState(0);
  const [entryIndex, setEntryIndex] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const activeEntries = score.measures[measureIndex];
  const selected = entryIndex === null ? undefined : activeEntries[entryIndex];

  function setMeasure(index: number) {
    setMeasureIndex(index);
    setEntryIndex(null);
    setMessage('');
  }

  function storeEntries(entries: Entry[]) {
    if (!fitsMeasure(entries, score.meter)) {
      setMessage(`Không đủ phách trong ô nhịp ${measureIndex + 1}.`);
      return false;
    }
    onChange({ ...score, measures: score.measures.map((measure, position) => position === measureIndex ? entries : measure) });
    setMessage('');
    return true;
  }

  function putEntry(pitch: number | null) {
    if (selected) {
      storeEntries(activeEntries.map((entry, position) => position === entryIndex ? { ...entry, pitch } : entry));
      return;
    }
    storeEntries([...activeEntries, { pitch, duration }]);
  }

  function chooseDuration(value: Duration) {
    if (entryIndex !== null && selected) {
      const updated = activeEntries.map((entry, index) => index === entryIndex ? { ...entry, duration: value } : entry);
      if (!storeEntries(updated)) return;
    }
    setDuration(value);
    setMessage('');
  }

  function selectEntry(index: number) {
    setEntryIndex(index);
    setDuration(activeEntries[index].duration);
    setMessage('');
  }

  function changeMeter(meter: Meter) {
    const overflow = score.measures.findIndex(entries => !fitsMeasure(entries, meter));
    if (overflow !== -1) {
      setMessage(`Ô nhịp ${overflow + 1} có quá nhiều phách cho nhịp ${meter}/4.`);
      return;
    }
    onChange({ ...score, meter });
    setMessage('');
  }

  function addMeasure() {
    onChange({ ...score, measures: [...score.measures, []] });
    setMeasure(score.measures.length);
  }

  function deleteEntry() {
    if (entryIndex === null) return;
    storeEntries(activeEntries.filter((_, index) => index !== entryIndex));
    setEntryIndex(null);
  }

  return (
    <>
      <View style={[styles.editorHeading, wide && styles.editorHeadingWide]}>
        <View style={styles.titleField}>
          <Text style={styles.label}>Tên bản nhạc</Text>
          <TextInput
            accessibilityLabel="Tên bản nhạc"
            maxLength={100}
            placeholder="Bản nhạc chưa đặt tên"
            placeholderTextColor={palette.muted}
            selectTextOnFocus
            value={score.title}
            onChangeText={title => onChange({ ...score, title })}
            style={[styles.titleInput, wide && styles.titleInputWide]}
          />
        </View>
        <View style={styles.settings}>
          <Text style={styles.label}>Nhịp</Text>
          {([3, 4] as const).map(meter => (
            <Button key={meter} label={`${meter}/4`} selected={score.meter === meter} onPress={() => changeMeter(meter)} />
          ))}
        </View>
      </View>

      <View style={[styles.editorColumns, wide && styles.editorColumnsWide]}>
        <View style={[styles.scorePanel, wide && styles.scorePanelWide]}>
          <View style={styles.panelHeader}>
            <Text accessibilityRole="header" style={styles.editorSectionTitle}>Khuông nhạc</Text>
            <Button label="+ Ô nhịp" tone="primary" onPress={addMeasure} />
          </View>
          <View style={[styles.measure, styles.measureActive]}>
            <View style={styles.measureHeading}>
              <Text style={styles.measureLabel}>Ô nhịp {measureIndex + 1}</Text>
              <Text style={styles.meta}>{measureLength(activeEntries) / 4}/{score.meter} phách</Text>
            </View>
            <Staff
              entries={activeEntries}
              meter={score.meter}
              selectedEntry={entryIndex}
              onAdd={putEntry}
              onSelect={selectEntry}
            />
            {activeEntries.length === 0 && (
              <Text style={[styles.meta, styles.staffHint]}>Chạm lên khuông để đặt nốt.</Text>
            )}
          </View>
          {score.measures.length > 1 && (
            <View style={styles.measureStrip}>
              <View style={styles.panelHeader}>
                <Text style={styles.label}>{score.measures.length} ô nhịp</Text>
                <Button
                  label={overview ? 'Thu gọn' : 'Xem toàn bản'}
                  selected={overview}
                  onPress={() => setOverview(value => !value)}
                  tone="ghost"
                />
              </View>
              <View style={styles.measureTabs}>
                {score.measures.map((_, index) => (
                  <Button
                    key={index}
                    label={String(index + 1)}
                    accessibilityLabel={`Chọn ô nhịp ${index + 1}`}
                    selected={index === measureIndex}
                    onPress={() => setMeasure(index)}
                  />
                ))}
              </View>
            </View>
          )}
        </View>

        <View style={[styles.card, wide && styles.toolbarWide]}>
          <View style={styles.panelHeader}>
            <Text accessibilityRole="header" style={styles.editorSectionTitle}>
              {selected ? 'Sửa ký hiệu' : 'Nhập ký hiệu'}
            </Text>
            {selected && <Button label="Bỏ chọn" onPress={() => setMeasure(measureIndex)} tone="ghost" />}
          </View>
          <View style={styles.controlSection}>
            <Text style={styles.label}>Trường độ</Text>
            <View style={styles.controls}>
              {DURATIONS.map(item => (
                <Button key={item.ticks} label={item.name} selected={duration === item.ticks} onPress={() => chooseDuration(item.ticks)} />
              ))}
            </View>
          </View>
          <View style={styles.controlSection}>
            <Text style={styles.label}>Cao độ</Text>
            <View style={styles.controls}>
              {PITCHES.map(pitch => (
                <Button key={pitch} label={pitchName(pitch)} onPress={() => putEntry(pitch)} selected={selected?.pitch === pitch} />
              ))}
            </View>
          </View>
          <View style={styles.controls}>
            <Button label="Dấu lặng" onPress={() => putEntry(null)} selected={selected?.pitch === null} />
            {selected && <Button label="Xóa ký hiệu" onPress={deleteEntry} danger />}
          </View>
          <View accessibilityLiveRegion="polite" style={message ? styles.feedback : undefined}>
            {message ? <Text style={styles.message}>{message}</Text> : null}
          </View>
        </View>
      </View>

      {overview && (
        <View style={styles.overview}>
          <Text accessibilityRole="header" style={styles.editorSectionTitle}>Toàn bản nhạc</Text>
          <View style={styles.overviewGrid}>
            {score.measures.map((entries, index) => (
              <View key={index} style={[styles.measure, styles.overviewMeasure, wide && styles.overviewMeasureWide]}>
                <View style={styles.measureHeading}>
                  <Text style={styles.measureLabel}>Ô nhịp {index + 1}</Text>
                  <Text style={styles.meta}>{measureLength(entries) / 4}/{score.meter} phách</Text>
                </View>
                <Staff entries={entries} meter={score.meter} selectedEntry={null} />
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );
}
