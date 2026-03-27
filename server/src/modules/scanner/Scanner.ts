import { v4 as uuidv4 } from 'uuid';
import type { DiscoveredDevice, DeviceType } from '../../types';

// --------------- Internal Types ---------------

interface ScannerOptions {
  refreshInterval?: number;
  timeoutDuration?: number;
}

// --------------- Scanner Class ---------------

/**
 * Scanner module — discovers local devices via WiFi (mDNS/Bonjour), BLE Advertisement,
 * and IRBridge (mDNS).
 *
 * NOTE: mDNS and BLE require system-level APIs that are not available in a plain Node.js
 * environment without native add-ons. The discovery methods below are **stubs** that
 * simulate device discovery for development and testing purposes.
 *
 * TODO: Replace stub implementations with real hardware integrations:
 *   - WiFi/mDNS: use `bonjour-service` or `mdns` npm package
 *   - BLE: use `@abandonware/noble` npm package
 *   - IRBridge: use mDNS with service type `_irbridge._tcp`
 */
export class Scanner {
  refreshInterval: number;
  timeoutDuration: number;

  private discoveredDevices: Map<string, DiscoveredDevice> = new Map();
  private deviceDiscoveredCallbacks: Array<(device: DiscoveredDevice) => void> = [];
  private scanTimeoutCallbacks: Array<() => void> = [];

  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private timeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private isScanning = false;

  constructor(options: ScannerOptions = {}) {
    this.refreshInterval = options.refreshInterval ?? 30_000;
    this.timeoutDuration = options.timeoutDuration ?? 60_000;
  }

  // --------------- Public API ---------------

  startScan(): void {
    if (this.isScanning) return;
    this.isScanning = true;
    this.discoveredDevices.clear();

    // Run an initial scan immediately
    this._runDiscovery();

    // Refresh every `refreshInterval` ms
    this.refreshTimer = setInterval(() => {
      this._runDiscovery();
    }, this.refreshInterval);

    // Trigger timeout if no devices found within `timeoutDuration` ms
    this.timeoutTimer = setTimeout(() => {
      if (this.discoveredDevices.size === 0) {
        this.stopScan();
        this.scanTimeoutCallbacks.forEach((cb) => cb());
      }
    }, this.timeoutDuration);
  }

  stopScan(): void {
    if (!this.isScanning) return;
    this.isScanning = false;

    if (this.refreshTimer !== null) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.timeoutTimer !== null) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
  }

  onDeviceDiscovered(callback: (device: DiscoveredDevice) => void): void {
    this.deviceDiscoveredCallbacks.push(callback);
  }

  onScanTimeout(callback: () => void): void {
    this.scanTimeoutCallbacks.push(callback);
  }

  /** Returns a snapshot of all currently discovered devices. */
  getDiscoveredDevices(): DiscoveredDevice[] {
    return Array.from(this.discoveredDevices.values());
  }

  // --------------- Private Discovery Logic ---------------

  private _runDiscovery(): void {
    this._discoverWiFiDevices();
    this._discoverBLEDevices();
    this._discoverIRBridgeDevices();
  }

  /**
   * WiFi device discovery via mDNS/Bonjour.
   * TODO: Replace with real mDNS implementation using `bonjour-service` or `mdns`.
   */
  private _discoverWiFiDevices(): void {
    // STUB: Simulate mDNS discovery of smart home devices on the local network.
    // In production, browse for services like `_http._tcp`, `_smartplug._tcp`, etc.
    const stubDevices: Array<Omit<DiscoveredDevice, 'id'>> = [
      {
        name: 'Smart Plug Living Room',
        type: 'smart_plug' as DeviceType,
        connectionMethod: 'WiFi',
        address: '192.168.1.101',
        metadata: { port: 80, serviceType: '_smartplug._tcp' },
      },
      {
        name: 'Smart Light Bedroom',
        type: 'light' as DeviceType,
        connectionMethod: 'WiFi',
        address: '192.168.1.102',
        metadata: { port: 80, serviceType: '_light._tcp' },
      },
    ];

    stubDevices.forEach((stub) => this._emitDevice(stub));
  }

  /**
   * BLE device discovery via BLE Advertisement scanning.
   * TODO: Replace with real BLE implementation using `@abandonware/noble`.
   */
  private _discoverBLEDevices(): void {
    // STUB: Simulate BLE advertisement discovery.
    // In production, start noble scanning and listen for `discover` events.
    const stubDevices: Array<Omit<DiscoveredDevice, 'id'>> = [
      {
        name: 'BLE Thermostat',
        type: 'thermostat' as DeviceType,
        connectionMethod: 'BT',
        address: 'AA:BB:CC:DD:EE:01',
        metadata: { rssi: -65, manufacturerData: '' },
      },
    ];

    stubDevices.forEach((stub) => this._emitDevice(stub));
  }

  /**
   * IRBridge discovery via mDNS (service type `_irbridge._tcp`).
   * TODO: Replace with real mDNS implementation browsing `_irbridge._tcp`.
   */
  private _discoverIRBridgeDevices(): void {
    // STUB: Simulate mDNS discovery of IRBridge devices.
    // In production, browse for `_irbridge._tcp` services and resolve their addresses.
    const stubDevices: Array<Omit<DiscoveredDevice, 'id'>> = [
      {
        name: 'IR Gateway Living Room',
        type: 'ir_gateway' as DeviceType,
        connectionMethod: 'IRBridge',
        address: '192.168.1.200',
        metadata: {
          port: 8080,
          serviceType: '_irbridge._tcp',
          managedDevices: ['AC-001', 'TV-001'],
        },
      },
    ];

    stubDevices.forEach((stub) => this._emitDevice(stub));
  }

  // --------------- Helpers ---------------

  private _emitDevice(partial: Omit<DiscoveredDevice, 'id'>): void {
    // Use address as a stable key so the same device isn't duplicated across refreshes
    const key = `${partial.connectionMethod}:${partial.address}`;
    if (this.discoveredDevices.has(key)) return;

    const device: DiscoveredDevice = { id: uuidv4(), ...partial };
    this.discoveredDevices.set(key, device);
    this.deviceDiscoveredCallbacks.forEach((cb) => cb(device));
  }
}
