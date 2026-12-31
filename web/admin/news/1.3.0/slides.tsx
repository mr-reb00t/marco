import type { NewsSlide } from '../index';
import { Ready } from '../Ready';
import { VideoOption } from './drawings';

const MOVES = 'preset=canvas&shot=doorCam&play=motion&photo=hills';

export const slides: NewsSlide[] = [
  { id: 'window', feature: 'doorbellWindow', points: [undefined, 'doorbellLive'], screen: 'doorbell=window&photo=drawn', to: { page: 'doorbell' } },
  { id: 'camera', edition: 'self-hosted', feature: ['homeassistant', 'camerasLan'], screen: MOVES, to: { page: 'layout', anchor: 'layout-presets' } },
  { id: 'cameraCloud', edition: 'cloud', feature: 'screenBuilder', screen: MOVES, to: { page: 'layout', anchor: 'layout-presets' } },
  { id: 'video', feature: 'ambientVideo', picture: () => <VideoOption />, to: { page: 'videos', feature: 'videos' } },
  { id: 'ready', closing: true, picture: () => <Ready /> },
];
