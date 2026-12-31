// Personalizado Vídeo card (self-hosted only): the videos of its own settings (props: source, files, albums, order,
// sound, volume, fit) one after another inside the card, with web/display/videoPlayer.ts. The list comes from
// GET /api/display/videos?item=<card id>, so the display never names a file or an album.
import type { DisplayCanvasItem, VideoPlaylist, VideoSettings } from '../../../shared/types';
import { getJSON } from '../../api';
import { ctx } from '../../ctx';
import { isPreview, mediaUrl, withScreen } from '../../identity';
import { demoPlaylist, videoEnv, VideoPlayer } from '../../videoPlayer';
import type { AdapterEnv, CanvasAdapter } from './types';

function video(item0: DisplayCanvasItem): CanvasAdapter {
  let env: AdapterEnv;
  let player: VideoPlayer | null = null;
  let sig = '';
  const props = () => (env?.item() ?? item0).props as unknown as VideoSettings;
  const listSig = () => {
    const p = props();
    return JSON.stringify([p.source, p.files, p.immichAlbumIds, p.order]);
  };
  const list = (): Promise<VideoPlaylist> => {
    if (videoEnv.demo) return Promise.resolve(demoPlaylist(Number(ctx.params.get('cardVideos') ?? 1)));
    return getJSON<VideoPlaylist>(withScreen(`/api/display/videos?item=${encodeURIComponent(env.item().id)}`));
  };
  const apply = () => {
    if (!player) return;
    const p = props();
    // never sound in the admin's preview
    player.setSettings({ sound: !!p.sound && !isPreview, volume: Number(p.volume ?? 60), fit: p.fit === 'cover' ? 'cover' : 'contain' });
    const s = listSig();
    if (s !== sig) {
      if (sig) void player.refresh();
      sig = s;
    }
  };
  return {
    mount(root, e) {
      env = e;
      root.classList.add('cv-video');
      sig = listSig();
      player = new VideoPlayer(root, { id: item0.id, fetch: list, src: (u) => mediaUrl(u), calm: () => env.calm(), t: (k) => ctx.t(k) });
      apply();
    },
    update() {
      apply();
    },
    data(topic) {
      if (topic === 'config') player?.relabel();
    },
    destroy() {
      player?.destroy();
      player = null;
    },
  };
}

export const VIDEO_ADAPTERS: Record<string, (item: DisplayCanvasItem) => CanvasAdapter> = {
  video: (item) => video(item),
};
