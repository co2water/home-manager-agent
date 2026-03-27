import { v4 as uuidv4 } from 'uuid';
import type {
  DiscoveredDevice,
  Credentials,
  ConnectionResult,
  ConnectionProfile,
  ConnectionError,
} from '../../types';
import { DeviceRegistry } from '../../registry/DeviceRegistry';

// --------------- Internal Types ---------------

interface ConnectorOptions {
  connectionTimeoutMs?: number;
  registry?: DeviceRegistry;
}

// --------------- Connector Class ---------------

/**
 * Connector module — establishes and manages device connections for WiFi, BT, and IRBridge.
 *
 * NOTE: Actual hardware communication (TCP, BT stack, HTTP/WebSocket) requires
 * platform-specific APIs. The connection methods below are **stubs** that simulate
 * the connection flow for development and testing purposes.
 *
 * TODO: Replace stub implementations with real hardware integrations:
 *   - WiFi: use Node.js `net` module for TCP connections
 *   - BT: use `@abandonware/noble` or `node-bluetooth` for BT pairing
 *   - IRBridge: use `axios` or `ws` for HTTP/WebSocket connections
 */
export class Connector {
  private readonly connectionTimeoutMs: number;
  private readonly registry: DeviceRegistry;
  private readonly activeConnections: Map<string, ConnectionProfile> = new Map();
  private credentialsCallback: ((device: DiscoveredDevice) => Promise<Credentials>) | null = null;

  constructor(options: ConnectorOptions = {}) {
    this.connectionTimeoutMs = options.connectionTimeoutMs ?? 10_000;
    this.registry = options.registry ?? new DeviceRegistry();
  }

  // --------------- Public API ---------------

  /**
   * Establish a connection to a discovered device.
   * Returns a ConnectionResult with success/failure info.
   * Times out after `connectionTimeoutMs` (default 10 seconds).
   */
  async connect(device: DiscoveredDevice, credentials?: Credentials): Promise<ConnectionResult> {
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<ConnectionResult>((resolve) => {
      timeoutHandle = setTimeout(() => {
        resolve({
          success: false,
          error: {
            code: 'TIMEOUT',
            message: `Connection to device "${device.name}" timed out after ${this.connectionTimeoutMs / 1000} seconds.`,
            retryable: true,
          },
        });
      }, this.connectionTimeoutMs);
    });

    const connectPromise = this._doConnect(device, credentials);

    const result = await Promise.race([connectPromise, timeoutPromise]).finally(() => {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
    });

    if (result.success && result.profile) {
      this.activeConnections.set(device.id, result.profile);
      await this.registry.save(result.profile);
    }

    return result;
  }

  /**
   * Disconnect from a device by its ID.
   */
  async disconnect(deviceId: string): Promise<void> {
    const profile = this.activeConnections.get(deviceId);
    if (!profile) return;

    this.activeConnections.delete(deviceId);
    await this.registry.updateStatus(deviceId, 'disconnected');
  }

  /**
   * Register a callback to be invoked when credentials are required for a connection.
   */
  onCredentialsRequired(callback: (device: DiscoveredDevice) => Promise<Credentials>): void {
    this.credentialsCallback = callback;
  }

  /**
   * Returns the list of currently active connection device IDs.
   */
  getActiveConnections(): string[] {
    return Array.from(this.activeConnections.keys());
  }

  // --------------- Private Connection Logic ---------------

  private async _doConnect(
    device: DiscoveredDevice,
    credentials?: Credentials,
  ): Promise<ConnectionResult> {
    try {
      switch (device.connectionMethod) {
        case 'WiFi':
          return await this._connectWiFi(device, credentials);
        case 'BT':
          return await this._connectBluetooth(device, credentials);
        case 'IRBridge':
          return await this._connectIRBridge(device, credentials);
        default:
          return {
            success: false,
            error: {
              code: 'UNSUPPORTED_METHOD',
              message: `Unsupported connection method: ${(device as DiscoveredDevice).connectionMethod}`,
              retryable: false,
            },
          };
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: {
          code: 'UNKNOWN_ERROR',
          message: `Unexpected error while connecting to "${device.name}": ${message}`,
          retryable: true,
        },
      };
    }
  }

  /**
   * WiFi device connection via TCP.
   * TODO: Replace stub with real TCP connection using Node.js `net` module.
   */
  private async _connectWiFi(
    device: DiscoveredDevice,
    credentials?: Credentials,
  ): Promise<ConnectionResult> {
    // STUB: Simulate TCP connection to a WiFi smart home device.
    // In production, open a TCP socket to device.address:port and perform handshake.

    // If credentials are required and not provided, request them
    let resolvedCredentials = credentials;
    if (!resolvedCredentials && this.credentialsCallback) {
      try {
        resolvedCredentials = await this.credentialsCallback(device);
      } catch {
        return {
          success: false,
          error: {
            code: 'CREDENTIALS_CANCELLED',
            message: 'User cancelled credential input.',
            retryable: true,
          },
        };
      }
    }

    // Simulate connection failure if wrong password provided
    if (resolvedCredentials?.password === 'wrong_password') {
      return {
        success: false,
        error: {
          code: 'AUTH_FAILED',
          message: 'Authentication failed: incorrect password.',
          retryable: true,
        },
      };
    }

    const profile: ConnectionProfile = {
      id: device.id,
      name: device.name,
      type: device.type,
      connectionMethod: 'WiFi',
      address: device.address,
      port: (device.metadata['port'] as number | undefined) ?? 80,
      lastConnectedAt: new Date(),
      status: 'connected',
      metadata: device.metadata,
    };

    return { success: true, profile };
  }

  /**
   * Bluetooth device connection via BT pairing flow.
   * TODO: Replace stub with real BT pairing using `@abandonware/noble` or `node-bluetooth`.
   */
  private async _connectBluetooth(
    device: DiscoveredDevice,
    credentials?: Credentials,
  ): Promise<ConnectionResult> {
    // STUB: Simulate BT pairing flow.
    // In production, initiate BT pairing with device.address (MAC) and handle pairing codes.

    // If pairing code is required and not provided, request it
    let resolvedCredentials = credentials;
    if (!resolvedCredentials && this.credentialsCallback) {
      try {
        resolvedCredentials = await this.credentialsCallback(device);
      } catch {
        return {
          success: false,
          error: {
            code: 'CREDENTIALS_CANCELLED',
            message: 'User cancelled BT pairing input.',
            retryable: true,
          },
        };
      }
    }

    // Simulate pairing failure if wrong pairing code provided
    if (resolvedCredentials?.pairingCode === 'wrong_code') {
      return {
        success: false,
        error: {
          code: 'BT_PAIRING_FAILED',
          message: 'Bluetooth pairing failed: incorrect pairing code.',
          retryable: true,
        },
      };
    }

    const profile: ConnectionProfile = {
      id: device.id,
      name: device.name,
      type: device.type,
      connectionMethod: 'BT',
      address: device.address,
      macAddress: device.address,
      pairingKey: resolvedCredentials?.pairingKey ?? uuidv4(),
      lastConnectedAt: new Date(),
      status: 'connected',
      metadata: device.metadata,
    };

    return { success: true, profile };
  }

  /**
   * IRBridge connection via HTTP/WebSocket.
   * TODO: Replace stub with real HTTP/WebSocket connection using `axios` or `ws`.
   */
  private async _connectIRBridge(
    device: DiscoveredDevice,
    _credentials?: Credentials,
  ): Promise<ConnectionResult> {
    // STUB: Simulate HTTP/WebSocket connection to an IRBridge device.
    // In production, send an HTTP GET to http://device.address:port/api/status
    // and establish a WebSocket connection for real-time IR command delivery.

    const profile: ConnectionProfile = {
      id: device.id,
      name: device.name,
      type: device.type,
      connectionMethod: 'IRBridge',
      address: device.address,
      port: (device.metadata['port'] as number | undefined) ?? 8080,
      lastConnectedAt: new Date(),
      status: 'connected',
      metadata: device.metadata,
    };

    return { success: true, profile };
  }
}
