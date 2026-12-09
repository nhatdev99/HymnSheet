import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Staff } from './Staff';
import {
  createScore, Duration, DURATIONS, Entry, fitsMeasure, HIGHEST_PITCH, measureLength,
  Meter, pitchName, readScores, Score,
} from './score';

const STORAGE_KEY = 'hymnsheet:scores:v1';
const PITCHES = Array.from({ length: HIGHEST_PITCH + 1 }, (_, index) => index);
const ink = '#16372e';
const muted = '#4f665d';
const green = '#17654e';

type ButtonProps = {
  label: string;
  onPress: () => void;
  selected?: boolean;
  primary?: boolean;
  danger?: boolean;
};

function Button({ label, onPress, selected, primary, danger }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, (selected || primary) && styles.buttonActive,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonText, (selected || primary) && styles.buttonTextActive, danger && styles.danger]}>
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
  const [fontReady, fontError] = useFonts({ Bravura: require('../assets/Bravura.otf') });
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
            <View style={styles.logo}><Text style={styles.logoText}>♪</Text></View>
            <Text style={styles.brand}>HymnSheet</Text>
          </View>
          {score && <Button label="‹ Thư viện" onPress={() => setActiveId(null)} />}
        </View>
        {scores && (
          <View style={styles.statusBar}>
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
          <ActivityIndicator color={green} accessibilityLabel="Đang tải thư viện" />
        ) : score ? (
          <Editor key={score.id} score={score} onChange={updateScore} />
        ) : (
          <>
            <View style={styles.libraryHero}>
              <Text style={styles.title}>Thư viện bản nhạc</Text>
              <Button label="+ Tạo bản nhạc" onPress={addScore} primary />
            </View>
            {scores.length === 0 && (
              <Text style={styles.empty}>Tạo một bản nhạc để bắt đầu viết giai điệu trên khuông nhạc.</Text>
            )}
            {scores.map(item => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => setActiveId(item.id)}
                style={({ pressed }) => [styles.libraryItem, pressed && styles.pressed]}
              >
                <View style={styles.libraryIcon}><Text style={styles.libraryIconText}>♫</Text></View>
                <View style={styles.libraryText}>
                  <Text style={styles.sectionTitle}>{item.title.trim() || 'Bản nhạc chưa đặt tên'}</Text>
                  <Text style={styles.meta}>Nhịp {item.meter}/4 · {item.measures.length} ô nhịp</Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            ))}
          </>
        )}
      </View>
    </ScrollView>
  );
}

function Editor({ score, onChange }: { score: Score; onChange: (score: Score) => void }) {
  const { width } = useWindowDimensions();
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

  function storeEntries(index: number, entries: Entry[]) {
    if (!fitsMeasure(entries, score.meter)) {
      setMessage(`Không đủ phách trong ô nhịp ${index + 1}.`);
      return false;
    }
    onChange({ ...score, measures: score.measures.map((measure, position) => position === index ? entries : measure) });
    setMessage('');
    return true;
  }

  function putEntry(pitch: number | null, index = measureIndex) {
    const entries = score.measures[index];
    if (index === measureIndex && entryIndex !== null && selected) {
      storeEntries(index, entries.map((entry, position) => position === entryIndex ? { ...entry, pitch } : entry));
      return;
    }
    if (storeEntries(index, [...entries, { pitch, duration }])) setMeasure(index);
  }

  function chooseDuration(value: Duration) {
    if (entryIndex !== null && selected) {
      const updated = activeEntries.map((entry, index) => index === entryIndex ? { ...entry, duration: value } : entry);
      if (!storeEntries(measureIndex, updated)) return;
    }
    setDuration(value);
    setMessage('');
  }

  function selectEntry(measure: number, index: number) {
    setMeasure(measure);
    setEntryIndex(index);
    setDuration(score.measures[measure][index].duration);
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
    storeEntries(measureIndex, activeEntries.filter((_, index) => index !== entryIndex));
    setEntryIndex(null);
  }

  return (
    <>
      <View style={styles.editorHeading}>
        <Text style={styles.meta}>Tên bản nhạc</Text>
        <TextInput
          accessibilityLabel="Tên bản nhạc"
          maxLength={100}
          placeholder="Bản nhạc chưa đặt tên"
          placeholderTextColor={muted}
          selectTextOnFocus
          value={score.title}
          onChangeText={title => onChange({ ...score, title })}
          style={styles.titleInput}
        />
      </View>
      <View style={styles.settings}>
        <Text style={styles.sectionTitle}>Nhịp</Text>
        {([3, 4] as const).map(meter => (
          <Button key={meter} label={`${meter}/4`} selected={score.meter === meter} onPress={() => changeMeter(meter)} />
        ))}
      </View>

      <View style={styles.scorePanel}>
        <View style={styles.panelHeader}>
          <Text style={styles.sectionTitle}>Khuông nhạc</Text>
          <Button label="+ Ô nhịp" onPress={addMeasure} />
        </View>
        <View style={styles.measures}>
          {score.measures.map((entries, index) => {
            const active = index === measureIndex;
            return (
              <View key={index} style={[
                styles.measure, width >= 720 && styles.measureWide, active && styles.measureActive,
              ]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Chọn ô nhịp ${index + 1}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => setMeasure(index)}
                  style={styles.measureHeading}
                >
                  <Text style={[styles.measureLabel, active && styles.measureLabelActive]}>Ô nhịp {index + 1}</Text>
                  <Text style={styles.meta}>{measureLength(entries) / 4}/{score.meter} phách</Text>
                </Pressable>
                <Staff
                  entries={entries}
                  meter={score.meter}
                  selectedEntry={active ? entryIndex : null}
                  onAdd={pitch => putEntry(pitch, index)}
                  onSelect={position => selectEntry(index, position)}
                />
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.panelHeader}>
          <Text style={styles.sectionTitle}>{selected ? 'Sửa ký hiệu' : 'Nhập ký hiệu'}</Text>
          <Text style={styles.meta}>Ô nhịp {measureIndex + 1}</Text>
        </View>
        <View style={styles.controls}>
          {DURATIONS.map(item => (
            <Button key={item.ticks} label={item.name} selected={duration === item.ticks} onPress={() => chooseDuration(item.ticks)} />
          ))}
        </View>
        <Text style={styles.meta}>
          {selected ? 'Chạm khuông hoặc chọn cao độ để sửa ký hiệu đang chọn.' : 'Chạm khuông hoặc chọn cao độ để thêm nốt.'}
        </Text>
        <View style={styles.controls}>
          {PITCHES.map(pitch => (
            <Button key={pitch} label={pitchName(pitch)} onPress={() => putEntry(pitch)} selected={selected?.pitch === pitch} />
          ))}
        </View>
        <View style={styles.controls}>
          <Button label="Dấu lặng" onPress={() => putEntry(null)} selected={selected?.pitch === null} />
          {selected && (
            <>
              <Button label="Xóa ký hiệu" onPress={deleteEntry} danger />
              <Button label="Bỏ chọn" onPress={() => setMeasure(measureIndex)} />
            </>
          )}
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f4f6ef' },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  page: { width: '100%', maxWidth: 940, alignSelf: 'center', gap: 16 },
  header: { paddingVertical: 14, minHeight: 68, borderBottomWidth: 1, borderColor: '#d9e3d8', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 10, backgroundColor: green, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#fff', fontSize: 23, fontWeight: '700' },
  brand: { color: ink, fontSize: 21, fontWeight: '800', letterSpacing: -0.5 },
  statusBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  libraryHero: { gap: 14, alignItems: 'flex-start', paddingTop: 10 },
  title: { fontSize: 34, color: ink, fontWeight: '800', letterSpacing: -1.1 },
  editorHeading: { gap: 5 },
  titleInput: { color: ink, fontSize: 29, fontWeight: '800', backgroundColor: '#fffdf7', borderRadius: 12, borderWidth: 1, borderColor: '#cddcd0', paddingHorizontal: 14, paddingVertical: 10, minHeight: 55 },
  settings: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 16, color: ink, fontWeight: '800' },
  meta: { color: muted, fontSize: 13, lineHeight: 19 },
  empty: { padding: 18, borderRadius: 14, backgroundColor: '#e8f0e5', color: muted, fontSize: 15, lineHeight: 23 },
  libraryItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: '#fffdf7', borderWidth: 1, borderColor: '#d9e3d8', borderRadius: 14 },
  libraryIcon: { borderRadius: 9, backgroundColor: '#e4f2e8', width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  libraryIconText: { color: green, fontSize: 22 },
  libraryText: { flex: 1 },
  chevron: { fontSize: 23, color: muted },
  scorePanel: { padding: 12, borderRadius: 16, backgroundColor: '#e9eee5', gap: 10 },
  panelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  measures: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  measure: { width: '100%', paddingHorizontal: 10, paddingTop: 4, backgroundColor: '#fffdf7', borderRadius: 12, borderWidth: 1, borderColor: '#d9e3d8' },
  measureWide: { width: '49.3%' },
  measureActive: { borderColor: green, backgroundColor: '#fffdf7' },
  measureHeading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  measureLabel: { color: muted, fontSize: 13, fontWeight: '700' },
  measureLabelActive: { color: green },
  card: { padding: 14, borderRadius: 16, gap: 12, backgroundColor: '#fffdf7', borderWidth: 1, borderColor: '#d9e3d8' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  message: { color: '#a13035', fontSize: 13 },
  button: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#cddcd0', backgroundColor: '#f7faf4' },
  buttonActive: { borderColor: green, backgroundColor: green },
  buttonText: { color: ink, fontSize: 14, fontWeight: '700' },
  buttonTextActive: { color: '#ffffff' },
  danger: { color: '#a13035' },
  pressed: { opacity: 0.74 },
});
