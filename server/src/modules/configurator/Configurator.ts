import type {
  DeviceConfig,
  WriteResult,
  ParseError,
  BatchResult,
  Result,
} from '../../types';

// --------------- Internal Types ---------------

interface ConfiguratorOptions {
  writeTimeoutMs?: number;
}

// --------------- Configurator Class ---------------

/**
 * Configurator module — reads, writes, exports, and imports device configurations.
 *
 * Configurations are stored in-memory (Map) for development and testing.
 *
 * TODO: Replace in-memory store with real device communication:
 *   - WiFi devices: HTTP GET/PUT to device REST API (e.g. http://device.address/api/config)
 *   - BT devices: GATT characteristic read/write
 *   - IRBridge: HTTP API to IRBridge for IR device config
 */
export class Configurator {
  private readonly writeTimeoutMs: number;

  // TODO: Replace with real device communication layer
  private readonly configStore: Map<string, DeviceConfig> = new Map();

  constructor(options: ConfiguratorOptions = {}) {
    this.writeTimeoutMs = options.writeTimeoutMs ?? 5_000;
  }

  // --------------- Public API ---------------

  /**
   * Read the current configuration for a device.
   * TODO: Replace stub with real device read (HTTP/BT/IR).
   */
  async readConfig(deviceId: string): Promise<DeviceConfig> {
    const stored = this.configStore.get(deviceId);
    if (stored) {
      return { ...stored, parameters: stored.parameters.map((p) => ({ ...p })) };
    }
    // Return a default empty config if none exists
    return {
      deviceId,
      parameters: [],
      version: '1.0',
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Write a configuration to a device.
   * Enforces a 5-second timeout. On success, performs a round-trip verification
   * (re-reads and compares). If verification fails or times out, returns failure.
   */
  async writeConfig(deviceId: string, config: DeviceConfig): Promise<WriteResult> {
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<WriteResult>((resolve) => {
      timeoutHandle = setTimeout(() => {
        resolve({ success: false, error: `Write to device "${deviceId}" timed out after ${this.writeTimeoutMs / 1000} seconds.` });
      }, this.writeTimeoutMs);
    });

    const writePromise = this._doWriteAndVerify(deviceId, config);

    return Promise.race([writePromise, timeoutPromise]).finally(() => {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
    });
  }

  /**
   * Export the current configuration for a device as a JSON string.
   */
  async exportConfig(deviceId: string): Promise<string> {
    const config = await this.readConfig(deviceId);
    return this.serializeConfig(config);
  }

  /**
   * Import a configuration from a JSON string and write it to the device.
   */
  async importConfig(deviceId: string, json: string): Promise<WriteResult> {
    const parseResult = this.parseConfig(json);
    if (!parseResult.ok) {
      return {
        success: false,
        error: `JSON parse error at line ${parseResult.error.line ?? '?'}, column ${parseResult.error.column ?? '?'}: ${parseResult.error.message}`,
      };
    }
    const config = { ...parseResult.value, deviceId };
    return this.writeConfig(deviceId, config);
  }

  /**
   * Parse a JSON string into a DeviceConfig.
   * Returns a Result — never throws. On failure, includes line/column info in ParseError.
   */
  parseConfig(json: string): Result<DeviceConfig, ParseError> {
    if (!json || json.trim() === '') {
      return {
        ok: false,
        error: { message: 'Input is empty', line: 1, column: 1, position: 0 },
      };
    }

    try {
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return {
          ok: false,
          error: { message: 'Root value must be a JSON object', line: 1, column: 1, position: 0 },
        };
      }
      const obj = parsed as Record<string, unknown>;
      if (typeof obj['deviceId'] !== 'string') {
        return {
          ok: false,
          error: { message: 'Missing or invalid "deviceId" field', line: 1, column: 1, position: 0 },
        };
      }
      if (!Array.isArray(obj['parameters'])) {
        return {
          ok: false,
          error: { message: 'Missing or invalid "parameters" field', line: 1, column: 1, position: 0 },
        };
      }
      return { ok: true, value: parsed as DeviceConfig };
    } catch (err: unknown) {
      return { ok: false, error: this._extractParseError(err, json) };
    }
  }

  /**
   * Serialize a DeviceConfig to a pretty-printed JSON string.
   */
  serializeConfig(config: DeviceConfig): string {
    return JSON.stringify(config, null, 2);
  }

  /**
   * Write a configuration to multiple devices in parallel.
   * Returns a BatchResult with one entry per device ID.
   */
  async batchWriteConfig(deviceIds: string[], config: DeviceConfig): Promise<BatchResult> {
    const results = await Promise.all(
      deviceIds.map(async (deviceId) => {
        try {
          const result = await this.writeConfig(deviceId, config);
          return { deviceId, success: result.success, error: result.error };
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          return { deviceId, success: false, error: message };
        }
      }),
    );
    return { results };
  }

  // --------------- Private Helpers ---------------

  /**
   * Perform the actual write and round-trip verification.
   * TODO: Replace stub with real device write + read-back.
   */
  private async _doWriteAndVerify(deviceId: string, config: DeviceConfig): Promise<WriteResult> {
    // Preserve original config in case write fails
    const original = this.configStore.get(deviceId);

    try {
      // TODO: Replace with real device write (HTTP PUT / BT GATT write / IR config)
      const configToStore: DeviceConfig = {
        ...config,
        deviceId,
        updatedAt: new Date().toISOString(),
      };
      this.configStore.set(deviceId, configToStore);

      // Round-trip verification: re-read and compare
      const verified = await this.readConfig(deviceId);
      const isEquivalent = this._configsEquivalent(configToStore, verified);

      if (!isEquivalent) {
        // Restore original on verification failure
        if (original !== undefined) {
          this.configStore.set(deviceId, original);
        } else {
          this.configStore.delete(deviceId);
        }
        return { success: false, error: 'Round-trip verification failed: written config does not match read-back config.' };
      }

      return { success: true, verifiedConfig: verified };
    } catch (err: unknown) {
      // Restore original on error
      if (original !== undefined) {
        this.configStore.set(deviceId, original);
      } else {
        this.configStore.delete(deviceId);
      }
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  }

  /**
   * Compare two DeviceConfig objects for semantic equivalence.
   */
  private _configsEquivalent(a: DeviceConfig, b: DeviceConfig): boolean {
    if (a.deviceId !== b.deviceId) return false;
    if (a.parameters.length !== b.parameters.length) return false;
    for (let i = 0; i < a.parameters.length; i++) {
      const pa = a.parameters[i];
      const pb = b.parameters[i];
      if (pa.key !== pb.key || pa.value !== pb.value || pa.type !== pb.type || pa.writable !== pb.writable) {
        return false;
      }
    }
    return true;
  }

  /**
   * Extract line/column information from a JSON.parse SyntaxError.
   */
  private _extractParseError(err: unknown, json: string): ParseError {
    const message = err instanceof Error ? err.message : String(err);

    // Try to extract position from the error message (V8 format: "at position N")
    const positionMatch = /at position (\d+)/i.exec(message);
    if (positionMatch) {
      const position = parseInt(positionMatch[1], 10);
      const { line, column } = this._positionToLineColumn(json, position);
      return { message, line, column, position };
    }

    // Try to extract line/column from the error message (some engines: "line N column N")
    const lineColMatch = /line (\d+) column (\d+)/i.exec(message);
    if (lineColMatch) {
      const line = parseInt(lineColMatch[1], 10);
      const column = parseInt(lineColMatch[2], 10);
      return { message, line, column };
    }

    // Fallback: scan the JSON to find the first invalid character
    const fallbackPos = this._findFirstInvalidPosition(json);
    if (fallbackPos !== null) {
      const { line, column } = this._positionToLineColumn(json, fallbackPos);
      return { message, line, column, position: fallbackPos };
    }

    return { message, line: 1, column: 1, position: 0 };
  }

  /**
   * Convert a character position to line/column numbers (1-indexed).
   */
  private _positionToLineColumn(text: string, position: number): { line: number; column: number } {
    const safePos = Math.min(position, text.length);
    const before = text.slice(0, safePos);
    const lines = before.split('\n');
    const line = lines.length;
    const column = (lines[lines.length - 1]?.length ?? 0) + 1;
    return { line, column };
  }

  /**
   * Find the first character position that makes the JSON invalid.
   * Returns null if not found.
   */
  private _findFirstInvalidPosition(json: string): number | null {
    // Try progressively shorter substrings to find where parsing first fails
    for (let i = json.length - 1; i >= 0; i--) {
      try {
        JSON.parse(json.slice(0, i));
        return i; // parsing succeeded up to i, so position i is where it breaks
      } catch {
        // continue
      }
    }
    return 0;
  }
}
