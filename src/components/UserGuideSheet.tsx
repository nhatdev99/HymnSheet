import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  AppIcon,
  AppIconName,
  AppleButton,
  GroupedSection,
  radii,
  Sheet,
  spacing,
  typeScale,
  useAppTheme,
} from '../ui';

const GUIDE_TOPICS: readonly {
  icon: AppIconName;
  title: string;
  steps: string[];
}[] = [
  {
    icon: 'musicNote',
    title: 'Nhập nốt, lời & hợp âm',
    steps: [
      'Chạm trực tiếp vào dòng kẻ trên khuông nhạc để đặt nốt. Chọn trường độ (trắng, đen, móc đơn) và dấu hóa ở thanh dưới.',
      'Ở tab Lời, bạn có thể dán cả đoạn lời tiếng Việt để ứng dụng tự rải từng chữ vào các nốt nhạc.',
      'Ở tab Hợp âm, bấm Tự tạo hợp âm hoặc chạm vào một hợp âm để xem hình thế bấm Guitar và phím Piano.',
      'Bấm nhầm có thể quay lại ngay bằng nút Hoàn tác ở góc dưới trái.',
    ],
  },
  {
    icon: 'camera',
    title: 'Quét bản nhạc từ ảnh & tệp .pdf',
    steps: [
      'Tại Thư viện, chạm nút Quét ảnh / PDF để chụp bản nhạc giấy, chọn ảnh có sẵn hoặc mở tệp .pdf, .xml, .json.',
      'Bạn có thể tải trước gói nhận diện trên máy trong Cài đặt để quét ảnh kể cả khi không có mạng.',
    ],
  },
  {
    icon: 'play',
    title: 'Nghe thử, Rải âm & Bắt tông',
    steps: [
      'Bấm nút Phát trên góc phải trình soạn để nghe ngay; chạm vào thanh phát nhỏ để đổi nhạc cụ (Piano, Organ, Guitar), bật Rải âm với 4 kiểu đệm và chỉnh cân bằng âm lượng.',
      'Chạm vào tên bài hát phía trên để sửa thông tin, dùng Chạm bắt nhịp để đo tốc độ và bấm Bắt tông nhanh trước khi hát.',
    ],
  },
  {
    icon: 'stage',
    title: 'Chế độ Trình diễn & Danh sách hát',
    steps: [
      'Gom nhiều bài vào tab Danh sách hát để chuyển bài liên tục khi đi lễ hay biểu diễn.',
      'Khi Trình diễn, chạm giữa màn hình để ẩn/hiện thanh công cụ, chạm hai mép trái/phải để lật trang, hoặc mở Giọng để đổi giọng và chọn Capo Guitar.',
    ],
  },
  {
    icon: 'backup',
    title: 'Xuất bản in & Sao lưu thư viện',
    steps: [
      'Trong menu "…" của bài hát, chọn Xuất & In để tạo bản in .pdf, chia sẻ lời & hợp âm dạng văn bản qua Zalo, hoặc xuất tệp .xml / .json.',
      'Vào Cài đặt → Sao lưu toàn bộ thư viện định kỳ để luôn an toàn dữ liệu khi đổi máy hoặc cập nhật ứng dụng.',
    ],
  },
];

export function UserGuideSheet({
  visible,
  onClose,
  onReplayOnboarding,
}: {
  visible: boolean;
  onClose: () => void;
  onReplayOnboarding: () => void;
}) {
  const { colors } = useAppTheme();

  return (
    <Sheet visible={visible} onClose={onClose} title="Hướng dẫn sử dụng" doneLabel="Xong">
      {GUIDE_TOPICS.map(topic => (
        <GroupedSection key={topic.title}>
          <View style={styles.topicWrap}>
            <View style={styles.topicHeader}>
              <View style={[styles.iconBadge, { backgroundColor: colors.tintSoft }]}>
                <AppIcon name={topic.icon} size={18} color={colors.tint} />
              </View>
              <Text style={[styles.topicTitle, { color: colors.label }]}>{topic.title}</Text>
            </View>
            {topic.steps.map((step, idx) => (
              <View key={idx} style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.tint }]}>•</Text>
                <Text style={[styles.bulletText, { color: colors.secondaryLabel }]}>{step}</Text>
              </View>
            ))}
          </View>
        </GroupedSection>
      ))}

      <AppleButton
        label="Xem lại màn hình chào mừng"
        icon="sparkles"
        variant="tinted"
        onPress={() => {
          onClose();
          onReplayOnboarding();
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  topicWrap: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  topicHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: 2,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicTitle: {
    ...typeScale.headline,
    flex: 1,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  bulletDot: {
    ...typeScale.body,
    lineHeight: 21,
  },
  bulletText: {
    ...typeScale.subheadline,
    flex: 1,
    lineHeight: 21,
  },
});
