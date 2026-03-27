// ============================================================
// DeviceCard tests — status class rendering
// ============================================================

import { statusIndicatorClass } from '../components/DeviceCard';
import type { DeviceStatus } from '../types';

describe('statusIndicatorClass', () => {
  it('returns green pulse for connected', () => {
    const cls = statusIndicatorClass('connected');
    expect(cls).toContain('bg-green-500');
    expect(cls).toContain('animate-pulse');
  });

  it('returns yellow pulse for connecting', () => {
    const cls = statusIndicatorClass('connecting');
    expect(cls).toContain('bg-yellow-400');
    expect(cls).toContain('animate-pulse');
  });

  it('returns red (no pulse) for disconnected', () => {
    const cls = statusIndicatorClass('disconnected');
    expect(cls).toContain('bg-red-500');
    expect(cls).not.toContain('animate-pulse');
  });

  it('returns red (no pulse) for offline', () => {
    const cls = statusIndicatorClass('offline');
    expect(cls).toContain('bg-red-500');
    expect(cls).not.toContain('animate-pulse');
  });

  it('covers all DeviceStatus values', () => {
    const statuses: DeviceStatus[] = ['connected', 'disconnected', 'offline', 'connecting'];
    for (const s of statuses) {
      expect(() => statusIndicatorClass(s)).not.toThrow();
    }
  });
});
