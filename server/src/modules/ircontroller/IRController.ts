import type {
  IRCommand,
  IRCommandResult,
  IRDevice,
  ControlInterface,
} from '../../types';

// --------------- Internal Types ---------------

interface IRControllerOptions {
  commandTimeoutMs?: number;
}

/**
 * IRController module — sends IR commands via IRBridge to IR-controlled devices.
 *
 * NOTE: Actual HTTP/WebSocket communication with the IRBridge hardware requires
 * real network calls. The methods below are **stubs** that simulate the flow
 * for development and testing purposes.
 *
 * TODO: Replace stub implementations with real integrations:
 *   - sendCommand: POST to http://<bridgeAddress>/api/command via axios or fetch
 *   - listIRDevices: GET http://<bridgeAddress>/api/devices
 *   - getControlInterface: GET http://<bridgeAddress>/api/devices/<deviceId>/interface
 */
export class IRController {
  private readonly commandTimeoutMs: number;

  /** Tracks which bridges are currently offline */
  private readonly offlineBridges: Set<string> = new Set();

  /**
   * In-memory store of IR devices per bridge.
   * Key: bridgeId, Value: list of IRDevice managed by that bridge.
   *
   * TODO: Populate from DeviceRegistry / IRBridge discovery in production.
   */
  private readonly bridgeDevices: Map<string, IRDevice[]> = new Map();

  constructor(options: IRControllerOptions = {}) {
    this.commandTimeoutMs = options.commandTimeoutMs ?? 3_000;
  }

  // --------------- Public API ---------------

  /**
   * Send an IR command to a device via the specified IRBridge.
   *
   * - Times out after `commandTimeoutMs` (default 3 seconds).
   * - If the bridge is offline, returns failure immediately without waiting.
   * - On timeout, returns { success: false, sentAt: undefined, error: '...' }.
   */
  async sendCommand(
    bridgeId: string,
    deviceId: string,
    command: IRCommand,
  ): Promise<IRCommandResult> {
    // Fail immediately if bridge is offline — no need to wait for timeout
    if (this.offlineBridges.has(bridgeId)) {
      return {
        success: false,
        sentAt: undefined,
        error: `IRBridge "${bridgeId}" is offline. Command not sent.`,
      };
    }

    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<IRCommandResult>((resolve) => {
      timeoutHandle = setTimeout(() => {
        // Mark bridge as offline after a timeout
        this.offlineBridges.add(bridgeId);
        resolve({
          success: false,
          sentAt: undefined,
          error: `IRBridge "${bridgeId}" did not respond within ${this.commandTimeoutMs / 1000} seconds. Marked as offline.`,
        });
      }, this.commandTimeoutMs);
    });

    const sendPromise = this._doSendCommand(bridgeId, deviceId, command);

    return Promise.race([sendPromise, timeoutPromise]).finally(() => {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
    });
  }

  /**
   * List all IR devices managed by the specified IRBridge.
   *
   * Returns an empty array if the bridge is offline or has no registered devices.
   *
   * TODO: Replace stub with real HTTP GET to IRBridge /api/devices endpoint.
   */
  async listIRDevices(bridgeId: string): Promise<IRDevice[]> {
    // TODO: In production, fetch from http://<bridgeAddress>/api/devices
    return this.bridgeDevices.get(bridgeId) ?? [];
  }

  /**
   * Get the control interface (button list) for a specific IR device.
   *
   * IMPORTANT: This method must return the ControlInterface even when the
   * IRBridge is offline — the button list must NOT be cleared or emptied.
   *
   * TODO: Replace stub with real HTTP GET to IRBridge /api/devices/<deviceId>/interface.
   */
  async getControlInterface(irDeviceId: string): Promise<ControlInterface> {
    // Search across all bridges for the device
    for (const devices of this.bridgeDevices.values()) {
      const device = devices.find((d) => d.id === irDeviceId);
      if (device) {
        // Return the stored ControlInterface regardless of bridge online/offline status
        return device.controlInterface;
      }
    }

    // Device not found — return empty interface (stub default)
    // TODO: In production, load from DeviceRegistry or IRBridge API
    return { buttons: [] };
  }

  /**
   * Mark an IRBridge as offline.
   * Subsequent sendCommand calls will fail immediately without waiting for timeout.
   */
  setBridgeOffline(bridgeId: string): void {
    this.offlineBridges.add(bridgeId);
  }

  /**
   * Mark an IRBridge as online (clear offline flag).
   * Subsequent sendCommand calls will attempt to reach the bridge normally.
   */
  setBridgeOnline(bridgeId: string): void {
    this.offlineBridges.delete(bridgeId);
  }

  /**
   * Check whether a bridge is currently marked as offline.
   */
  isBridgeOffline(bridgeId: string): boolean {
    return this.offlineBridges.has(bridgeId);
  }

  /**
   * Register IR devices for a bridge (used in tests and stub setup).
   * TODO: In production, populate from DeviceRegistry / IRBridge discovery.
   */
  registerDevices(bridgeId: string, devices: IRDevice[]): void {
    this.bridgeDevices.set(bridgeId, devices);
  }

  // --------------- Private Implementation ---------------

  /**
   * Stub implementation of the actual IR command send.
   *
   * TODO: Replace with real HTTP POST to http://<bridgeAddress>/api/command:
   *   const response = await axios.post(`http://${bridge.address}/api/command`, command);
   *   return { success: response.data.ok, sentAt: new Date(), error: response.data.error };
   */
  private async _doSendCommand(
    _bridgeId: string,
    _deviceId: string,
    _command: IRCommand,
  ): Promise<IRCommandResult> {
    // STUB: Simulate successful IR command delivery
    // In production, this would send an HTTP POST to the IRBridge and await confirmation
    return {
      success: true,
      sentAt: new Date(),
    };
  }
}
