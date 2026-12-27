import type { MqttConfig } from '../../web/shared/types';
export const MQTT_DEFAULTS: Readonly<MqttConfig>;
export function isMqttHost(h: unknown): boolean;
export function isBaseTopic(v: unknown): boolean;
export const MQTT_COMMANDS: string[];
