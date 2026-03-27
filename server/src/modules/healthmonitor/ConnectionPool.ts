/**
 * ConnectionPool — manages concurrent device connection slots.
 *
 * Enforces a maximum number of simultaneous device connections.
 * Default maximum is 10 devices.
 */

interface ConnectionPoolOptions {
  maxConnections?: number; // default 10
}

export class ConnectionPool {
  private readonly maxConnections: number;
  private readonly activeSlots: Set<string> = new Set();

  constructor(options: ConnectionPoolOptions = {}) {
    this.maxConnections = options.maxConnections ?? 10;
  }

  /**
   * Attempt to acquire a connection slot for a device.
   * Returns true if the slot was acquired, false if at capacity or already acquired.
   */
  acquire(deviceId: string): boolean {
    if (this.activeSlots.has(deviceId)) {
      // Already acquired — idempotent success
      return true;
    }
    if (this.activeSlots.size >= this.maxConnections) {
      return false;
    }
    this.activeSlots.add(deviceId);
    return true;
  }

  /**
   * Release the connection slot for a device.
   * No-op if the device has no active slot.
   */
  release(deviceId: string): void {
    this.activeSlots.delete(deviceId);
  }

  /**
   * Returns the number of currently active connections.
   */
  getActiveCount(): number {
    return this.activeSlots.size;
  }

  /**
   * Returns the maximum number of allowed connections.
   */
  getMaxConnections(): number {
    return this.maxConnections;
  }

  /**
   * Returns true if the pool has reached its maximum capacity.
   */
  isAtCapacity(): boolean {
    return this.activeSlots.size >= this.maxConnections;
  }
}
