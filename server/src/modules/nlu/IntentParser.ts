import { DeviceIntent, Entity } from '../../types';

// ============================================================
// IntentParser — 意圖識別與實體提取
// ============================================================

// Chinese action keyword mappings
const ZH_ACTION_MAP: Array<{ patterns: RegExp[]; action: string }> = [
  { patterns: [/打开|开启|开灯|开机|打開|開啟|開燈|開機/], action: 'power_on' },
  { patterns: [/关闭|关掉|关灯|关机|關閉|關掉|關燈|關機/], action: 'power_off' },
  { patterns: [/调高|升高|提高|調高|升高|提高/], action: 'increase' },
  { patterns: [/调低|降低|調低|降低/], action: 'decrease' },
  { patterns: [/调亮|调高亮度|調亮|調高亮度/], action: 'brightness_up' },
  { patterns: [/调暗|调低亮度|調暗|調低亮度/], action: 'brightness_down' },
  { patterns: [/调到|设置|设定|調到|設置|設定/], action: 'set' },
  { patterns: [/连接|连线|連接|連線/], action: 'connect' },
  { patterns: [/断开|断线|斷開|斷線/], action: 'disconnect' },
];

// English action keyword mappings
const EN_ACTION_MAP: Array<{ patterns: RegExp[]; action: string }> = [
  { patterns: [/\bturn\s+on\b|\bswitch\s+on\b|\bpower\s+on\b|\bturnon\b/i], action: 'power_on' },
  { patterns: [/\bturn\s+off\b|\bswitch\s+off\b|\bpower\s+off\b|\bturnoff\b/i], action: 'power_off' },
  { patterns: [/\bincrease\b|\braise\b|\bboost\b/i], action: 'increase' },
  { patterns: [/\bdecrease\b|\blower\b|\breduce\b/i], action: 'decrease' },
  { patterns: [/\bbrighten\b|\bbright(?:ness)?\s+up\b/i], action: 'brightness_up' },
  { patterns: [/\bdim\b|\bbright(?:ness)?\s+down\b/i], action: 'brightness_down' },
  { patterns: [/\bset\b|\badjust\b|\bchange\b/i], action: 'set' },
  { patterns: [/\bconnect\b/i], action: 'connect' },
  { patterns: [/\bdisconnect\b/i], action: 'disconnect' },
];

// Parameter extraction patterns
const TEMP_PATTERN = /(\d+(?:\.\d+)?)\s*(?:度|°C|°F|degrees?|celsius|fahrenheit)/i;
const NUMBER_PATTERN = /(\d+(?:\.\d+)?)/;
const PERCENT_PATTERN = /(\d+(?:\.\d+)?)\s*%/;

// Location keywords (Chinese + English)
const LOCATION_PATTERNS = [
  /客厅|客廳|living\s*room/i,
  /卧室|臥室|bedroom/i,
  /厨房|廚房|kitchen/i,
  /浴室|bathroom/i,
  /书房|書房|study/i,
  /阳台|陽台|balcony/i,
  /走廊|corridor|hallway/i,
  /餐厅|餐廳|dining\s*room/i,
  /车库|車庫|garage/i,
  /花园|花園|garden/i,
];

export class IntentParser {
  /**
   * Extract intent from text in the given language.
   * Returns a partial DeviceIntent (without targetDeviceId resolution).
   */
  extractIntent(text: string, language: 'zh' | 'en'): DeviceIntent | null {
    if (!text || !text.trim()) return null;

    const entities = this.extractEntities(text);
    const actionEntity = entities.find((e) => e.type === 'action');
    const deviceEntity = entities.find((e) => e.type === 'device_name');
    const paramEntity = entities.find((e) => e.type === 'parameter');

    if (!actionEntity) return null;

    const parameters: Record<string, string | number | boolean> = {};

    // Extract numeric parameter values
    if (paramEntity) {
      const tempMatch = paramEntity.value.match(TEMP_PATTERN);
      const percentMatch = paramEntity.value.match(PERCENT_PATTERN);
      const numMatch = paramEntity.value.match(NUMBER_PATTERN);

      if (tempMatch) {
        parameters['temperature'] = parseFloat(tempMatch[1]);
      } else if (percentMatch) {
        parameters['level'] = parseFloat(percentMatch[1]);
      } else if (numMatch) {
        parameters['value'] = parseFloat(numMatch[1]);
      }
    }

    return {
      targetDeviceId: '',
      targetDeviceName: deviceEntity?.value ?? '',
      action: actionEntity.value,
      parameters,
      sourceLanguage: language,
      rawInput: text,
      confidence: deviceEntity ? 0.85 : 0.5,
    };
  }

  /**
   * Extract all entities from text (language-agnostic).
   */
  extractEntities(text: string): Entity[] {
    if (!text || !text.trim()) return [];

    const entities: Entity[] = [];

    // Detect action entities
    const actionEntity = this._extractAction(text);
    if (actionEntity) entities.push(actionEntity);

    // Detect parameter entities (temperature, percentage, numbers with units)
    const paramEntity = this._extractParameter(text);
    if (paramEntity) entities.push(paramEntity);

    // Detect location entities
    const locationEntity = this._extractLocation(text);
    if (locationEntity) entities.push(locationEntity);

    // Detect device name entities (after removing action/param/location tokens)
    const deviceEntity = this._extractDeviceName(text, entities);
    if (deviceEntity) entities.push(deviceEntity);

    return entities;
  }

  private _extractAction(text: string): Entity | null {
    // Try Chinese patterns first
    for (const { patterns, action } of ZH_ACTION_MAP) {
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match && match.index !== undefined) {
          return {
            type: 'action',
            value: action,
            startIndex: match.index,
            endIndex: match.index + match[0].length,
          };
        }
      }
    }
    // Try English patterns
    for (const { patterns, action } of EN_ACTION_MAP) {
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match && match.index !== undefined) {
          return {
            type: 'action',
            value: action,
            startIndex: match.index,
            endIndex: match.index + match[0].length,
          };
        }
      }
    }
    return null;
  }

  private _extractParameter(text: string): Entity | null {
    // Temperature
    const tempMatch = text.match(TEMP_PATTERN);
    if (tempMatch && tempMatch.index !== undefined) {
      return {
        type: 'parameter',
        value: tempMatch[0],
        startIndex: tempMatch.index,
        endIndex: tempMatch.index + tempMatch[0].length,
      };
    }
    // Percentage
    const percentMatch = text.match(PERCENT_PATTERN);
    if (percentMatch && percentMatch.index !== undefined) {
      return {
        type: 'parameter',
        value: percentMatch[0],
        startIndex: percentMatch.index,
        endIndex: percentMatch.index + percentMatch[0].length,
      };
    }
    // Plain number after "调到/set to/to N"
    const setNumMatch = text.match(/(?:调到|調到|set\s+(?:to\s+)?|to\s+)(\d+(?:\.\d+)?)/i);
    if (setNumMatch && setNumMatch.index !== undefined) {
      return {
        type: 'parameter',
        value: setNumMatch[0],
        startIndex: setNumMatch.index,
        endIndex: setNumMatch.index + setNumMatch[0].length,
      };
    }
    return null;
  }

  private _extractLocation(text: string): Entity | null {
    for (const pattern of LOCATION_PATTERNS) {
      const match = text.match(pattern);
      if (match && match.index !== undefined) {
        return {
          type: 'location',
          value: match[0],
          startIndex: match.index,
          endIndex: match.index + match[0].length,
        };
      }
    }
    return null;
  }

  private _extractDeviceName(text: string, existingEntities: Entity[]): Entity | null {
    // Build a set of ranges already consumed by other entities
    const consumed = new Set<number>();
    for (const e of existingEntities) {
      for (let i = e.startIndex; i < e.endIndex; i++) consumed.add(i);
    }

    // Common device keywords (Chinese + English)
    const devicePatterns: RegExp[] = [
      /冷气|冷氣|空调|空調|AC|air\s*conditioner/i,
      /电灯|電燈|灯|燈|light|lamp/i,
      /电视|電視|TV|television/i,
      /风扇|電風扇|电风扇|fan/i,
      /暖气|暖氣|heater/i,
      /插座|socket|plug/i,
      /窗帘|窗簾|curtain/i,
      /音响|音響|speaker/i,
      /冰箱|refrigerator|fridge/i,
      /洗衣机|洗衣機|washer|washing\s*machine/i,
    ];

    for (const pattern of devicePatterns) {
      const match = text.match(pattern);
      if (match && match.index !== undefined) {
        // Check if this range overlaps with existing entities
        let overlaps = false;
        for (let i = match.index; i < match.index + match[0].length; i++) {
          if (consumed.has(i)) { overlaps = true; break; }
        }
        if (!overlaps) {
          // Try to extend with location prefix (e.g. "客厅冷气")
          const locationEntity = existingEntities.find((e) => e.type === 'location');
          if (locationEntity && locationEntity.endIndex === match.index) {
            return {
              type: 'device_name',
              value: text.slice(locationEntity.startIndex, match.index + match[0].length),
              startIndex: locationEntity.startIndex,
              endIndex: match.index + match[0].length,
            };
          }
          return {
            type: 'device_name',
            value: match[0],
            startIndex: match.index,
            endIndex: match.index + match[0].length,
          };
        }
      }
    }
    return null;
  }
}
