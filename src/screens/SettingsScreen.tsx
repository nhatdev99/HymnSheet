import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UserGuideSheet } from '../components/UserGuideSheet';
import type { PlaybackInstrument } from '../score';
import {
  AppThemeMode,
  ArpeggioPatternSetting,
  MEASURES_PER_ROW_OPTIONS,
  MUSIC_FONT_OPTIONS,
  musicFontAscentRatio,
  STAFF_SCALE_OPTIONS,
  VolumeLevel,
} from '../services/displaySettings';
import {
  exportFullLibraryBackup,
  pickAndParseLibraryBackup,
} from '../services/libraryBackup';
import {
  deleteOfflinePack,
  downloadOfflinePack,
  getOfflinePackStatus,
  OfflineDownloadProgress,
  OfflinePackStatus,
} from '../services/offlineOmrModels';
import { useAppState } from '../state/AppStateContext';
import {
  AppleButton,
  AppleToggle,
  GroupedSection,
  ListRow,
  radii,
  SegmentedControl,
  spacing,
  typeScale,
  useAppTheme,
} from '../ui';

const THEME_OPTIONS: readonly { value: AppThemeMode; label: string }[] = [
  { value: 'system', label: 'Theo máy' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
];

const INSTRUMENT_OPTIONS: readonly { value: PlaybackInstrument; label: string }[] = [
  { value: 'piano', label: 'Piano' },
  { value: 'organ', label: 'Organ' },
  { value: 'guitar', label: 'Guitar' },
];

const ARPEGGIO_PATTERN_OPTIONS: readonly { value: ArpeggioPatternSetting; label: string }[] = [
  { value: 'up-down', label: 'Lên-xuống' },
  { value: 'ballad', label: 'Ballad' },
  { value: 'alberti', label: 'Cổ điển' },
  { value: 'guitar-strum', label: 'Quạt đàn' },
];

const VOLUME_OPTIONS: readonly { value: VolumeLevel; label: string }[] = [
  { value: 'soft', label: 'Nhỏ' },
  { value: 'normal', label: 'Vừa' },
  { value: 'loud', label: 'Lớn' },
];

function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${Math.max(1, Math.round(mb))} MB`;
}

export function SettingsScreen({
  onReplayOnboarding,
}: {
  onReplayOnboarding?: () => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const {
    scores,
    setlists,
    displaySettings,
    setDisplaySettings,
    restoreLibraryBackup,
    showToast,
  } = useAppState();

  const [guideOpen, setGuideOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  const [pack, setPack] = useState<OfflinePackStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<OfflineDownloadProgress | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    getOfflinePackStatus()
      .then(setPack)
      .catch(() => setPack(null));
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function handleDownload() {
    setNotice(null);
    setDownloading(true);
    setProgress({ percent: 0, label: 'Đang chuẩn bị tải gói nhận diện…' });
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const next = await downloadOfflinePack(setProgress, controller.signal);
      setPack(next);
      setNotice({
        kind: 'ok',
        text: 'Đã tải xong. Từ giờ bạn có thể quét bản nhạc ngay trên máy mà không cần mạng.',
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        setNotice({
          kind: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Không tải được gói nhận diện. Vui lòng thử lại.',
        });
      }
    } finally {
      abortRef.current = null;
      setDownloading(false);
      setProgress(null);
    }
  }

  async function handleDelete() {
    setNotice(null);
    try {
      const next = await deleteOfflinePack();
      setPack(next);
      setNotice({ kind: 'ok', text: 'Đã xóa gói nhận diện khỏi bộ nhớ máy.' });
    } catch {
      setNotice({ kind: 'error', text: 'Không thể xóa gói dữ liệu lúc này.' });
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.groupedBg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'ios' ? insets.top + spacing.sm : spacing.lg,
            paddingBottom: spacing.xxxl + 40,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.largeTitle, { color: colors.label }]} accessibilityRole="header">
          Cài đặt
        </Text>

        {/* Appearance */}
        <GroupedSection title="Giao diện">
          <View style={styles.segmentPad}>
            <SegmentedControl
              options={THEME_OPTIONS}
              value={displaySettings.appTheme}
              onChange={appTheme => setDisplaySettings({ ...displaySettings, appTheme })}
              testIDPrefix="settings-theme"
            />
          </View>
        </GroupedSection>

        {/* Score Display */}
        <GroupedSection
          title="Hiển thị khuông nhạc"
          footer="Khi bật Vừa màn hình, khuông nhạc tự thu gọn để không cần cuộn ngang trên điện thoại."
        >
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
              Số ô nhịp mỗi dòng
            </Text>
            <SegmentedControl
              options={MEASURES_PER_ROW_OPTIONS}
              value={displaySettings.measuresPerRow}
              onChange={measuresPerRow =>
                setDisplaySettings({ ...displaySettings, measuresPerRow })
              }
              testIDPrefix="settings-mpr"
            />
          </View>

          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>Cỡ khuông nhạc</Text>
            <SegmentedControl
              options={STAFF_SCALE_OPTIONS}
              value={displaySettings.staffScale}
              onChange={staffScale => setDisplaySettings({ ...displaySettings, staffScale })}
              testIDPrefix="settings-scale"
            />
          </View>

          <ListRow
            title="Vừa màn hình"
            subtitle="Tự co giãn khuông nhạc theo chiều rộng"
            trailing={
              <AppleToggle
                value={displaySettings.fitToWidth}
                onValueChange={fitToWidth =>
                  setDisplaySettings({ ...displaySettings, fitToWidth })
                }
              />
            }
          />
          <ListRow
            title="Hiện hợp âm"
            trailing={
              <AppleToggle
                value={displaySettings.showChords}
                onValueChange={showChords =>
                  setDisplaySettings({ ...displaySettings, showChords })
                }
              />
            }
          />
          <ListRow
            title="Hiện lời bài hát"
            isLast
            trailing={
              <AppleToggle
                value={displaySettings.showLyrics}
                onValueChange={showLyrics =>
                  setDisplaySettings({ ...displaySettings, showLyrics })
                }
              />
            }
          />
        </GroupedSection>

        {/* Music Font */}
        <GroupedSection title="Phông chữ nốt nhạc">
          {MUSIC_FONT_OPTIONS.map((font, idx) => {
            const active = displaySettings.musicFont === font.id;
            const ascent = musicFontAscentRatio(font.id);
            return (
              <ListRow
                key={font.id}
                title={font.label}
                subtitle={font.subtitle}
                selected={active}
                isLast={idx === MUSIC_FONT_OPTIONS.length - 1}
                onPress={() => setDisplaySettings({ ...displaySettings, musicFont: font.id })}
                trailing={
                  <Text
                    style={{
                      fontFamily: font.id,
                      fontSize: 22,
                      lineHeight: Math.round(22 * ascent),
                      color: colors.label,
                      marginRight: spacing.xs,
                    }}
                  >
                    {'\uE050 \uE1D5'}
                  </Text>
                }
              />
            );
          })}
        </GroupedSection>

        {/* Playback Defaults */}
        <GroupedSection title="Nghe thử mặc định">
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>Nhạc cụ</Text>
            <SegmentedControl
              options={INSTRUMENT_OPTIONS}
              value={displaySettings.playbackInstrument}
              onChange={playbackInstrument =>
                setDisplaySettings({ ...displaySettings, playbackInstrument })
              }
            />
          </View>
          <ListRow
            title="Đệm rải âm"
            subtitle="Rải từng nốt trong hợp âm thay vì đánh cùng lúc"
            trailing={
              <AppleToggle
                value={displaySettings.playbackArpeggio}
                onValueChange={playbackArpeggio =>
                  setDisplaySettings({ ...displaySettings, playbackArpeggio })
                }
              />
            }
          />
          {displaySettings.playbackArpeggio ? (
            <View
              style={[
                styles.segmentPad,
                { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
              ]}
            >
              <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>Kiểu rải âm</Text>
              <SegmentedControl
                options={ARPEGGIO_PATTERN_OPTIONS}
                value={displaySettings.playbackArpeggioPattern}
                onChange={playbackArpeggioPattern =>
                  setDisplaySettings({ ...displaySettings, playbackArpeggioPattern })
                }
              />
            </View>
          ) : null}
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
              Âm lượng giai điệu
            </Text>
            <SegmentedControl
              options={VOLUME_OPTIONS}
              value={displaySettings.playbackMelodyVolume}
              onChange={playbackMelodyVolume =>
                setDisplaySettings({ ...displaySettings, playbackMelodyVolume })
              }
            />
          </View>
          <View
            style={[
              styles.segmentPad,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
              Âm lượng đệm đàn
            </Text>
            <SegmentedControl
              options={VOLUME_OPTIONS}
              value={displaySettings.playbackChordVolume}
              onChange={playbackChordVolume =>
                setDisplaySettings({ ...displaySettings, playbackChordVolume })
              }
            />
          </View>
          <ListRow
            title="Đếm nhịp trước khi phát"
            trailing={
              <AppleToggle
                value={displaySettings.playbackCountIn}
                onValueChange={playbackCountIn =>
                  setDisplaySettings({ ...displaySettings, playbackCountIn })
                }
              />
            }
          />
          <ListRow
            title="Tiếng đàn khi đặt nốt"
            isLast
            trailing={
              <AppleToggle
                value={displaySettings.playbackTapAudition}
                onValueChange={playbackTapAudition =>
                  setDisplaySettings({ ...displaySettings, playbackTapAudition })
                }
              />
            }
          />
        </GroupedSection>

        {/* Full Library Backup & Restore */}
        <GroupedSection
          title="Sao lưu & Khôi phục thư viện"
          footer="Lưu toàn bộ bản nhạc và danh sách hát ra 1 tệp .json để dễ dàng chuyển máy hoặc khôi phục khi cài lại ứng dụng."
        >
          <ListRow
            title="Sao lưu toàn bộ thư viện (.json)"
            subtitle={`${(scores ?? []).length} bản nhạc · ${setlists.length} danh sách hát`}
            icon="backup"
            chevron
            trailing={backupBusy ? <ActivityIndicator color={colors.tint} /> : null}
            onPress={async () => {
              if (backupBusy) return;
              setBackupBusy(true);
              try {
                await exportFullLibraryBackup(scores ?? [], setlists);
                showToast('Đã xuất tệp sao lưu toàn bộ thư viện.');
              } catch (err) {
                showToast(
                  err instanceof Error ? err.message : 'Không thể xuất tệp sao lưu lúc này.',
                );
              } finally {
                setBackupBusy(false);
              }
            }}
          />
          <ListRow
            title="Khôi phục từ tệp sao lưu (.json)"
            subtitle="Gộp thêm bài hát và danh sách hát chưa có trên máy"
            icon="folder"
            chevron
            isLast
            onPress={async () => {
              if (backupBusy) return;
              setBackupBusy(true);
              try {
                const parsed = await pickAndParseLibraryBackup();
                if (!parsed) return;
                const { addedScores, addedSetlists } = restoreLibraryBackup(
                  parsed.scores,
                  parsed.setlists,
                );
                showToast(
                  `Đã khôi phục thêm ${addedScores} bản nhạc và ${addedSetlists} danh sách hát.`,
                );
              } catch (err) {
                showToast(
                  err instanceof Error ? err.message : 'Tệp sao lưu không hợp lệ.',
                );
              } finally {
                setBackupBusy(false);
              }
            }}
          />
        </GroupedSection>

        {/* Help & Guide */}
        <GroupedSection title="Hỗ trợ & Hướng dẫn">
          <ListRow
            testID="settings-open-guide"
            title="Hướng dẫn sử dụng"
            subtitle="Cách chép nốt, rải lời, quét ảnh, bắt tông & sao lưu"
            icon="book"
            chevron
            isLast
            onPress={() => setGuideOpen(true)}
          />
        </GroupedSection>

        {/* On-device scan pack */}
        <GroupedSection
          title="Quét bản nhạc không cần mạng"
          footer="Tải gói nhận diện trên máy một lần để quét ảnh bản nhạc kể cả khi không có kết nối mạng."
        >
          <View style={styles.packWrap}>
            {pack === null ? (
              <ActivityIndicator color={colors.tint} />
            ) : !pack.supported ? (
              <Text style={[styles.packText, { color: colors.secondaryLabel }]}>
                Quét trực tiếp trên máy chỉ hỗ trợ trên ứng dụng điện thoại. Trên trình duyệt, ứng dụng sẽ quét qua mạng.
              </Text>
            ) : (
              <>
                <View style={styles.packStatusRow}>
                  <Text style={[styles.packTitle, { color: colors.label }]}>
                    Gói nhận diện trên máy
                  </Text>
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: pack.installed ? colors.tintSoft : colors.fill },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: pack.installed ? colors.tint : colors.secondaryLabel },
                      ]}
                    >
                      {pack.installed
                        ? `Đã tải (${formatMb(pack.totalBytes)})`
                        : 'Chưa tải'}
                    </Text>
                  </View>
                </View>

                {downloading && progress ? (
                  <View style={styles.progressWrap}>
                    <Text style={[styles.packText, { color: colors.secondaryLabel }]}>
                      {progress.label} ({Math.round(progress.percent * 100)}%)
                    </Text>
                    <View style={[styles.progressTrack, { backgroundColor: colors.fill }]}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            backgroundColor: colors.tint,
                            width: `${Math.max(4, Math.round(progress.percent * 100))}%`,
                          },
                        ]}
                      />
                    </View>
                    <AppleButton
                      label="Hủy tải"
                      variant="secondary"
                      onPress={() => abortRef.current?.abort()}
                    />
                  </View>
                ) : pack.installed ? (
                  <AppleButton
                    label="Xóa gói khỏi máy"
                    icon="trash"
                    variant="destructive"
                    onPress={handleDelete}
                  />
                ) : (
                  <AppleButton
                    label="Tải gói nhận diện (~87 MB)"
                    icon="download"
                    onPress={handleDownload}
                  />
                )}
              </>
            )}

            {notice ? (
              <Text
                style={[
                  styles.packNotice,
                  { color: notice.kind === 'error' ? colors.danger : colors.tint },
                ]}
              >
                {notice.text}
              </Text>
            ) : null}
          </View>
        </GroupedSection>

        {/* About */}
        <GroupedSection title="Giới thiệu">
          <ListRow title="Ứng dụng" value="HymnSheet" />
          <ListRow title="Phiên bản" value="1.2.0" />
          <ListRow
            title="Dữ liệu & Quyền riêng tư"
            subtitle="Bản nhạc được lưu trực tiếp trên máy của bạn, không yêu cầu tài khoản."
            isLast
          />
        </GroupedSection>
      </ScrollView>

      <UserGuideSheet
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
        onReplayOnboarding={() => onReplayOnboarding?.()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.xl,
    maxWidth: 820,
    width: '100%',
    alignSelf: 'center',
  },
  largeTitle: {
    ...typeScale.largeTitle,
    paddingTop: spacing.xs,
  },
  segmentPad: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  subLabel: {
    ...typeScale.footnote,
    fontWeight: '500',
    paddingHorizontal: spacing.xs,
  },
  packWrap: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  packStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  packTitle: {
    ...typeScale.headline,
  },
  packText: {
    ...typeScale.footnote,
  },
  badge: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
  },
  badgeText: {
    ...typeScale.caption1,
    fontWeight: '600',
  },
  progressWrap: {
    gap: spacing.sm,
  },
  progressTrack: {
    height: 6,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  packNotice: {
    ...typeScale.footnote,
    fontWeight: '500',
  },
});
