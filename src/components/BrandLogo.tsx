import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { BRAND_LOGO_PATH } from '../music/pdfHtmlExport';

const PATH_LENGTH = 356;
const AnimatedPath = Animated.createAnimatedComponent(Path);

type Variant = 'dark' | 'light' | 'gold';

type Props = {
  size?: number;
  variant?: Variant;
  /** Runs a gentle ~0.8s single-thread self-drawing animation on mount. */
  animateOnMount?: boolean;
};

/**
 * Flat continuous single-thread HymnSheet brand logo (1 unbroken Bezier curve:
 * melody wave flowing smoothly into beamed double eighth-notes).
 */
export function BrandLogo({ size = 36, variant = 'dark', animateOnMount = false }: Props) {
  const dashOffset = useRef(new Animated.Value(animateOnMount ? PATH_LENGTH : 0)).current;

  useEffect(() => {
    if (!animateOnMount) {
      dashOffset.setValue(0);
      return;
    }
    dashOffset.setValue(PATH_LENGTH);
    const anim = Animated.timing(dashOffset, {
      toValue: 0,
      duration: 820,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [animateOnMount, dashOffset]);

  const strokeColor = variant === 'light' ? '#146753' : '#F9D694';
  // Optical stroke weighting: slightly thicker when small so the thread stays crisp on mobile
  const strokeWidth = size <= 44 ? 6.8 : 6.0;
  const showDarkTile = variant === 'dark';

  return (
    <View
      accessible={false}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} viewBox="0 0 128 128">
        {showDarkTile && <Rect width={128} height={128} rx={28} fill="#123830" />}
        {animateOnMount ? (
          <AnimatedPath
            d={BRAND_LOGO_PATH}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={[PATH_LENGTH, PATH_LENGTH]}
            strokeDashoffset={dashOffset}
          />
        ) : (
          <Path
            d={BRAND_LOGO_PATH}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </Svg>
    </View>
  );
}
