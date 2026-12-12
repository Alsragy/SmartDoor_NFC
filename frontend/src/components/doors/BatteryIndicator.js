import { LOW_BATTERY_THRESHOLD } from '../../config/constants.js';
import { cx } from '../../utils/cx.js';
import { el } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';

export function batteryTone(percent) {
  if (percent < LOW_BATTERY_THRESHOLD) return 'critical';
  if (percent < 40) return 'warning';
  return 'success';
}

function batteryIcon(percent) {
  if (percent < LOW_BATTERY_THRESHOLD) return 'battery_alert';
  if (percent < 40) return 'battery_3_bar';
  if (percent < 80) return 'battery_5_bar';
  return 'battery_full';
}

export function createBatteryIndicator({ percent, voltage }) {
  const tone = batteryTone(percent);
  return el(
    'span',
    {
      className: cx('battery-indicator', `battery-indicator--${tone}`),
      title: `Baterai UPS ${percent}% (${voltage} V)`,
    },
    createIcon(batteryIcon(percent), { size: 16, className: 'icon-glyph--rotate-90' }),
    `UPS ${percent}%`,
  );
}
