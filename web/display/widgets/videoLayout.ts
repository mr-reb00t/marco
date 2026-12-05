// The Vídeos layout (self-hosted only): the screen's videos one after another on the whole screen, on black, with an
// optional small clock in a corner (the screen's clock format). The player is web/display/videoPlayer.ts; the list
// comes from GET /api/display/videos (the demo's from demoPlaylist).
import type { DisplayConfig, VideoPlaylist } from '../../shared/types';
import { formatTime } from '../../shared/i18n';
import { ctx } from '../ctx';
import { getJSON } from '../api';
import { isPreview, mediaUrl, withScreen } from '../identity';
import { current, onTick } from '../time';
import { demoPlaylist, videoEnv, VideoPlayer } from '../videoPlayer';

export class VideoLayout {
  private host: HTMLElement;
  private clock: HTMLElement;
  private player: VideoPlayer | null = null;
  private sig = '';
  private on = false;

  constructor(app: HTMLElement) {
    this.host = document.createElement('div');
    this.host.id = 'video-full';
    this.host.hidden = true;
    this.clock = document.createElement('div');
    this.clock.className = 'vp-clock';
    this.clock.hidden = true;
    this.host.appendChild(this.clock);
    app.appendChild(this.host);
    onTick((t) => {
      if (this.on && !this.clock.hidden && (t.minuteChanged || !this.clock.textContent)) this.drawClock();
    });
  }

  /** Every config pass: start, change or stop the player. */
  render(cfg: DisplayConfig, preset: string): void {
    const want = preset === 'video' && !!cfg.video;
    this.on = want;
    this.host.hidden = !want;
    if (!want || !cfg.video) {
      this.player?.destroy();
      this.player = null;
      this.sig = '';
      return;
    }
    const v = cfg.video;
    const sig = JSON.stringify([v.source, v.files, v.immichAlbumIds, v.order, cfg.screenId ?? '']);
    if (!this.player) {
      this.player = new VideoPlayer(this.host, {
        fetch: () => this.list(),
        src: (u) => mediaUrl(u),
        calm: () => ctx.lite,
        t: (k) => ctx.t(k),
      });
      this.host.appendChild(this.clock);
    } else if (sig !== this.sig) void this.player.refresh();
    else this.player.relabel();
    this.sig = sig;
    // never sound in the admin's preview
    this.player.setSettings({ sound: v.sound && !isPreview, volume: v.volume, fit: v.fit });
    this.clock.hidden = !v.clock;
    if (v.clock) this.drawClock();
  }

  private list(): Promise<VideoPlaylist> {
    if (videoEnv.demo) {
      const n = Number(ctx.params.get('videos') ?? 2);
      return Promise.resolve(demoPlaylist(Number.isFinite(n) ? n : 2, Number(ctx.params.get('vbroken')) || 0));
    }
    return getJSON<VideoPlaylist>(withScreen('/api/display/videos'));
  }

  private drawClock(): void {
    const cfg = ctx.cfg;
    this.clock.textContent = formatTime(current().now, ctx.tz, cfg.datetime.format24, cfg.datetime.showAmPm);
  }
}
