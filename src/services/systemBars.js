import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { EdgeToEdge } from '@capawesome/capacitor-android-edge-to-edge-support';

// Android paints its two bars itself, out of reach of the page's red layers. They take one color
// for the background and only light or dark icons, so red light means dark icons on dark red.
const BARS = {
  normal: { color: '#1F2937', style: SystemBarsStyle.Dark },
  redLight: { color: '#5A0000', style: SystemBarsStyle.Light },
};

/** Colors the Android status and navigation bar to match the page. Does nothing elsewhere. */
export async function applySystemBars(redLight) {
  if (Capacitor.getPlatform() !== 'android') return;
  const { color, style } = redLight ? BARS.redLight : BARS.normal;
  try {
    await EdgeToEdge.setStatusBarColor({ color });
    await EdgeToEdge.setNavigationBarColor({ color });
    await SystemBars.setStyle({ style });
  } catch (error) {
    console.warn('System bar color sync failed:', error);
  }
}
