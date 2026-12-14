import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  deleteOfflinePack,
  downloadOfflinePack,
  getOfflinePackStatus,
  OfflineDownloadProgress,
  OfflinePackStatus,
} from '../services/offlineOmrModels';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

type Props = {
  visible: boolean;
  onClose: () => void;
};

function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${Math.max(1, Math.round(mb))} MB`;
}

export function SettingsModal({ visible, onClose }: Props) {
  const [pack, setPack] = useState<OfflinePackStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<OfflineDownloadProgress | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!visible) return;
    setNotice(null);
    getOfflinePackStatus()
      .then(setPack)
      .catch(() => setPack(null));
  }, [visible]);

  function handleClose() {
    if (downloading) {
      abortRef.current?.abort();
      abortRef.current = null;
      setDownloading(false);
      setProgress(null);
    }
    onClose();
  }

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
        text: 'Đã tải xong! Từ giờ bạn có thể quét bản nhạc ngay trên máy mà không cần kết nối mạng.',
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Không tải được gói nhận diện. Vui lòng thử lại.',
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
      setNotice({ kind: 'ok', text: 'Đã xóa gói dữ liệu nhận diện khỏi bộ nhớ máy.' });
    } catch {
      setNotice({ kind: 'error', text: 'Không thể xóa gói dữ liệu lúc này.' });
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.card} onPress={e => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>Cài đặt</Text>
            <Button label="Đóng" tone="ghost" compact onPress={handleClose} />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Nhận diện bản nhạc không cần mạng</Text>
            <Text style={styles.description}>
              Tải một lần gói nhận diện về điện thoại để quét ảnh và tệp .pdf ngay cả khi không có
              kết nối mạng. Các bản nhạc bạn soạn luôn được lưu sẵn trên máy.
            </Text>

            {!pack ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={p.accent} />
                <Text style={styles.meta}>Đang kiểm tra bộ nhớ máy…</Text>
              </View>
            ) : !pack.supported ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Tính năng tải gói nhận diện về máy dành cho ứng dụng trên điện thoại. Trên trình
                  duyệt, bạn vẫn có thể quét ảnh, tách trang tệp .pdf và nhập tệp .json / .xml bình
                  thường.
                </Text>
              </View>
            ) : (
              <View style={styles.statusCard}>
                <View style={styles.statusRow}>
                  <Text style={styles.label}>Trạng thái gói dữ liệu</Text>
                  <Text style={[styles.badge, pack.installed && styles.badgeReady]}>
                    {pack.installed
                      ? `Đã sẵn sàng (${formatMb(pack.totalBytes)})`
                      : `Chưa tải (~${pack.estimatedDownloadMb} MB)`}
                  </Text>
                </View>

                {downloading && progress && (
                  <View style={styles.progressWrap}>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${Math.max(4, progress.percent)}%` }]} />
                    </View>
                    <Text style={styles.progressLabel}>
                      {progress.label} ({progress.percent}%)
                    </Text>
                  </View>
                )}

                <View style={styles.actions}>
                  {downloading ? (
                    <Button
                      label="Hủy tải"
                      danger
                      compact
                      onPress={() => {
                        abortRef.current?.abort();
                        setDownloading(false);
                        setProgress(null);
                      }}
                    />
                  ) : pack.installed ? (
                    <Button label="Xóa gói để giải phóng bộ nhớ" danger compact onPress={handleDelete} />
                  ) : (
                    <Button
                      label={`Tải gói nhận diện (~${pack.estimatedDownloadMb} MB)`}
                      tone="primary"
                      compact
                      onPress={handleDownload}
                    />
                  )}
                </View>
              </View>
            )}
          </View>

          {notice && (
            <View style={[styles.noticeBox, notice.kind === 'error' && styles.noticeError]}>
              <Text style={[styles.noticeText, notice.kind === 'error' && styles.noticeTextError]}>
                {notice.text}
              </Text>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 56, 48, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: p.paper,
    borderRadius: 20,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: p.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    color: p.ink,
    fontFamily: fonts.display,
    fontSize: 22,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 15,
  },
  description: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  meta: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  infoBox: {
    backgroundColor: p.input,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: p.border,
  },
  infoText: {
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  statusCard: {
    backgroundColor: p.input,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: p.border,
    gap: 10,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  badge: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
    backgroundColor: p.paper,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: p.border,
  },
  badgeReady: {
    color: p.accent,
    backgroundColor: p.accentSoft,
    borderColor: p.accent,
  },
  progressWrap: {
    gap: 5,
  },
  progressTrack: {
    height: 8,
    backgroundColor: p.paper,
    borderRadius: 99,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: p.border,
  },
  progressFill: {
    height: '100%',
    backgroundColor: p.accent,
    borderRadius: 99,
  },
  progressLabel: {
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  noticeBox: {
    backgroundColor: p.accentSoft,
    borderRadius: 10,
    padding: 10,
  },
  noticeError: {
    backgroundColor: '#fcebec',
  },
  noticeText: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 18,
  },
  noticeTextError: {
    color: p.danger,
  },
});
