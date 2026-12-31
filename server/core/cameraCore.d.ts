// Types for cameraCore.js: the parts the admin uses (validation before saving, the go2rtc address).
import type { CameraDef, CameraType } from '../../web/shared/types';

export const CAMERA_TYPES: readonly CameraType[];
export const CLOUD_CAMERA_TYPES: readonly CameraType[];
export const CAMERA_ID_RE: RegExp;
export const GO2RTC_STREAM_RE: RegExp;
export const MAX_CAMERAS: number;

export function isPrivateHost(hostname: string): boolean;
export function cameraUrlError(url: string, opts?: { lan?: boolean }): string | null;
export function cameraOrigin(url: string): string;
export function cameraFetchUrl(url: string, creds: { username: string; password: string } | null): string;
/** The camera has a live picture (MJPEG or go2rtc). */
export function cameraHasLive(cam: { type: string } | null | undefined): boolean;
export function go2rtcBase(url: string): string;
export function sanitizeCameras(
  raw: unknown,
  err: (path: string, message: string) => void,
  opts?: { lan?: boolean; newId?: () => string },
): CameraDef[];
