import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  checkWorkerHealth,
  DEFAULT_WORKER_URL,
  OmrSettings,
  resolveWorkerUrl,
  saveOmrSettings,
} from '../services/omrClient';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

type Props = {
  visible: boolean;
  settings: OmrSettings;
  onSaved: (next: OmrSettings) => void;
  onClose: () => void;
};

export function SettingsModal({ visible, settings, onSaved, onClose }: Props) {
  const [workerUrl, setWorkerUrl] = useState(settings.workerUrl);
  const [apiToken, setApiToken] = useState(settings.apiToken);
  const [status, setStatus] = useState<{ kind: 'idle' | 'ok' | 'error'; text: string }>({
    kind: 'idle',
    text: '',
  });
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (visible) {
      setWorkerUrl(settings.workerUrl);
      setApiToken(settings.apiToken);
      setStatus({ kind: 'idle', text: '' });
    }
  }, [visible, settings]);

  async function handleSave() {
    const next: OmrSettings = { workerUrl: workerUrl.trim(), apiToken: apiToken.trim() };
    await saveOmrSettings(next);
    onSaved(next);
    setStatus({ kind: 'ok', text: 'Đã lưu cấu hình Cloudflare Worker trên thiết bị.' });
  }

  async function handleTest() {
    const target = resolveWorkerUrl({ workerUrl, apiToken });
    if (!target) {
      setStatus({ kind: 'error', text: 'Chưa có URL Worker để kiểm tra.' });
      return;
    }
    setChecking(true);
    setStatus({ kind: 'idle', text: 'Đang kiểm tra kết nối…' });
    try {
      const health = await checkWorkerHealth(target, apiToken);
      setStatus({
        kind: 'ok',
        text: `Kết nối thành công · Model: ${health.model}${health.rateLimitPerHour ? ` · Giới hạn ${health.rateLimitPerHour} lượt/giờ` : ''}`,
      });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không kết nối được tới Cloudflare Worker.',
      });
    } finally {
      setChecking(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={e => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>Cài đặt Quét Cloudflare</Text>
            <Button label="Đóng" tone="ghost" compact onPress={onClose} />
          </View>

          <Text style={styles.description}>
            Khi ứng dụng được build sẵn biến môi trường{' '}
            <Text style={styles.code}>EXPO_PUBLIC_OMR_WORKER_URL</Text>, người dùng có thể quét ngay
            không cần nhập. Bạn chỉ cần điền bên dưới nếu muốn dùng Worker riêng hoặc test cục bộ.
          </Text>

          <View style={styles.defaultBox}>
            <Text style={styles.label}>Worker mặc định của bản build</Text>
            <Text style={styles.defaultValue}>
              {DEFAULT_WORKER_URL || '(Chưa gắn mặc định — hãy nhập URL bên dưới)'}
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>URL Cloudflare Worker ghi đè (tùy chọn)</Text>
            <TextInput
              accessibilityLabel="URL Cloudflare Worker"
              value={workerUrl}
              onChangeText={setWorkerUrl}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://hymnsheet-omr-worker.<user>.workers.dev"
              placeholderTextColor={p.muted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>API Token (chỉ nhập nếu Worker có khóa mật khẩu)</Text>
            <TextInput
              accessibilityLabel="API Token của Worker"
              value={apiToken}
              onChangeText={setApiToken}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="Để trống nếu Worker mở kèm rate-limit theo IP"
              placeholderTextColor={p.muted}
              style={styles.input}
            />
          </View>

          {status.text ? (
            <View style={[styles.statusBox, status.kind === 'error' && styles.statusError]}>
              <Text style={[styles.statusText, status.kind === 'error' && styles.statusTextError]}>
                {status.text}
              </Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button
              label={checking ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}
              disabled={checking}
              compact
              onPress={handleTest}
            />
            <Button label="Lưu cài đặt" tone="primary" compact onPress={handleSave} />
          </View>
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
    maxWidth: 500,
    backgroundColor: p.paper,
    borderRadius: 20,
    padding: 18,
    gap: 12,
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
  description: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  code: {
    fontFamily: fonts.strong,
    color: p.ink,
  },
  defaultBox: {
    backgroundColor: p.input,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: p.border,
    gap: 3,
  },
  defaultValue: {
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  field: {
    gap: 5,
  },
  label: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  input: {
    backgroundColor: p.input,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontFamily: fonts.body,
    fontSize: 13,
    color: p.ink,
  },
  statusBox: {
    backgroundColor: p.accentSoft,
    borderRadius: 9,
    padding: 10,
  },
  statusError: {
    backgroundColor: '#fcebec',
  },
  statusText: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 18,
  },
  statusTextError: {
    color: p.danger,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
});
