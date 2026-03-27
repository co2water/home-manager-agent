/**
 * HealthMonitor — monitors connected devices via heartbeat checks.
 *
 * Uses a timer pool (Map<deviceId, timer>) to independently maintain heartbeat
 * checks for each device. If a device's last response time exceeds offlineThreshold,
 * the onDeviceOffline callback is triggered. Each device's state is independent.
 */

interface HealthMonitorOptions {
  checkInterval?: number;    // ms between checks, default 15000
  offlineThreshold?: number; // ms without heartbeat before offline, default 30000
}

export class HealthMonitor {
  checkInterval: number;
  offlineThreshold: number;

  private readonly timers: Map<string, ReturnType<typeof setInterval>> = new Map();
  private readonly lastHeartbeat: Map<string, number> = new Map();
  private offlineCallback: ((deviceId: string) => void) | null = null;

  constructor(options: HealthMonitorOptions = {}) {
    this.checkInterval = options.checkInterval ?? 15_000;
    this.offlineThreshold = options.offlineThreshold ?? 30_000;
  }

  /**
   * Start monitoring a device. Records initial heartbeat and sets up a periodic check.
   * If already monitoring, this is a no-op.
   */
  startMonitoring(deviceId: string): void {
    if (this.timers.has(deviceId)) return;

    // Record initial heartbeat so the device isn't immediately considered offline
    this.lastHeartbeat.set(deviceId, Date.now());

    const timer = setInterval(() => {
      try {
        this._checkDevice(deviceId);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[HealthMonitor] Timer error for device "${deviceId}": ${message}`);
        // Attempt to restart monitoring for this device
        this._restartMonitoring(deviceId);
      }
    }, this.checkInterval);

    this.timers.set(deviceId, timer);
  }

  /**
   * Stop monitoring a device. Clears its timer and removes its heartbeat record.
   */
  stopMonitoring(deviceId: string): void {
    const timer = this.timers.get(deviceId);
    if (timer !== undefined) {
      clearInterval(timer);
      this.timers.delete(deviceId);
    }
    this.lastHeartbeat.delete(deviceId);
  }

  /**
   * Register a callback to be invoked when a device is detected as offline.
   */
  onDeviceOffline(callback: (deviceId: string) => void): void {
    this.offlineCallback = callback;
  }

  /**
   * Record a heartbeat for a device (updates its last response time).
   */
  recordHeartbeat(deviceId: string): void {
    this.lastHeartbeat.set(deviceId, Date.now());
  }

  /**
   * Returns the list of currently monitored device IDs.
   */
  getMonitoredDevices(): string[] {
    return Array.from(this.timers.keys());
  }

  // --------------- Private ---------------

  private _checkDevice(deviceId: string): void {
    const last = this.lastHeartbeat.get(deviceId);
    if (last === undefined) return;

    const elapsed = Date.now() - last;
    if (elapsed > this.offlineThreshold) {
      this.offlineCallback?.(deviceId);
    }
  }

  private _restartMonitoring(deviceId: string): void {
    // Clear the existing (broken) timer without removing heartbeat data
    const timer = this.timers.get(deviceId);
    if (timer !== undefined) {
      clearInterval(timer);
      this.timers.delete(deviceId);
    }
    // Re-start monitoring (preserves existing lastHeartbeat)
    const newTimer = setInterval(() => {
      try {
        this._checkDevice(deviceId);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[HealthMonitor] Restart timer error for device "${deviceId}": ${message}`);
      }
    }, this.checkInterval);
    this.timers.set(deviceId, newTimer);
  }
}
