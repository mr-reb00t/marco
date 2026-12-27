// Wifi de invitados (wifi): the network's name and the code a phone joins it with. The code comes drawn from the
// server (core/wifiCore.js): the password is never here, unless the card shows it in text. As large as the box allows,
// black on white with its margin whatever the theme, so a phone reads it from a couple of metres.
import { qrSvgOf, unpackQr } from '../../../../server/core/qr.js';
import { wifiOf } from '../../../../server/core/wifiCore.js';
import { ctx } from '../../ctx';
import { esc } from '../../dom';
import { isPreview } from '../../identity';
import type { AdapterEnv } from './types';
import { fitType, hint, houseCard } from './houseKit';

type Props = { ssid?: string; security?: string; hidden?: boolean; showPassword?: boolean; guestsOnly?: boolean };

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 10.2a11 11 0 0 1 15 0M7.4 13.4a6.8 6.8 0 0 1 9.2 0M10.2 16.5a2.8 2.8 0 0 1 3.6 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="19.2" r="1.3" fill="currentColor"/></svg>';

const kept = new Map<string, string>();
/** The code as SVG (kept: the same one is drawn at each resize). */
function codeSvg(qr: string): string {
  let svg = kept.get(qr);
  if (svg === undefined) {
    const code = unpackQr(qr);
    svg = code ? qrSvgOf(code) : '';
    if (kept.size > 8) kept.clear();
    kept.set(qr, svg);
  }
  return svg;
}

export const wifiCard = houseCard(() => ({
  cls: 'cv-wifi',
  topics: ['house'],
  html(env: AdapterEnv, box) {
    const p = env.item().props as Props;
    if (!p.ssid) return hint('📶', ctx.t('hsWifiNo'));
    const all = env.house.data();
    if (all === undefined) return '';
    const d = all?.wifi?.[env.item().id];
    // only while there are guests (privacy mode): nothing at all the rest of the time; the preview says so
    if (d?.off === 'guests') {
      if (!isPreview) return null;
      return hint('📶', ctx.t('hsWifi'));
    }
    if (isPreview && (!d || (d.of !== undefined && d.of !== wifiOf(p)))) return hint('📶', ctx.t('hsWifiSave'));
    if (d?.off === 'untrusted') return hint('📶', ctx.t('hsWifiTrust'));
    if (d?.off === 'server') return hint('📶', ctx.t('hsWifiServer'));
    if (d?.off === 'password') return hint('🔑', ctx.t('hsWifiNoPass'));
    const svg = d?.qr ? codeSvg(d.qr) : '';
    if (!svg) return '';
    // beside the code only where a name has room to be read
    const wide = box.w > box.h * 1.2 && box.w - Math.min(box.h, box.w * 0.56) > 19 * box.rem;
    const pass = p.security === 'open' ? `<span class="wf-pw is-open">${esc(ctx.t('hsWifiOpen'))}</span>`
      : d!.password ? `<span class="wf-pw"><small>${esc(ctx.t('hsWifiPass'))}</small><b${d!.password.length > 16 ? ' class="is-long"' : ''}>${esc(d!.password)}</b></span>` : '';
    return `<div class="hs wf ${wide ? 'is-row' : 'is-col'}"><div class="wf-qr">${svg}</div><div class="wf-box"><div class="hs-mid wf-txt"><span class="wf-t">${ICON}<span>${esc(ctx.t('hsWifi'))}</span></span>`
      + `<b class="wf-ssid${p.ssid.split(/\s/).some((x) => x.length > 13) ? ' is-long' : ''}">${esc(p.ssid)}</b>${pass}<span class="wf-scan">${esc(ctx.t('hsWifiScan'))}</span></div></div></div>`;
  },
  fit(root, env, box) {
    const wrap = root.querySelector<HTMLElement>('.wf')!;
    const qr = root.querySelector<HTMLElement>('.wf-qr')!;
    const el = root.querySelector<HTMLElement>('.wf-box')!;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    const row = wrap.classList.contains('is-row');
    const pass = !!root.querySelector('.wf-pw:not(.is-open)');
    const side = Math.floor(row ? Math.min(h, w * 0.56) : Math.min(w, h * (pass ? 0.62 : 0.68)));
    qr.style.width = qr.style.height = `${side}px`;
    fitType(el, env, box.rem, {
      lo: 1, hi: 3, want: 1.7,
      drop: () => el.querySelector<HTMLElement>('.wf-scan:not(.fit-hide)') ?? el.querySelector<HTMLElement>('.wf-t:not(.fit-hide)') ?? el.querySelector<HTMLElement>('.wf-pw.is-open:not(.fit-hide)'),
    });
  },
}));
