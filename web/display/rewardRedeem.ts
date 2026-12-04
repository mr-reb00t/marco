// Redeeming a reward on a touch screen (#53, family.allowRedeemOnScreen): a tap on a reward of the Rewards card's
// "All rewards" opens a sheet: who is it for (the kids with enough stars; the others greyed out with what they still
// need), then a confirmation with the stars it uses, then a short "done". Nothing is sent before the confirmation.
// The server checks everything again (routes/family.js POST /api/display/redeem).
import type { FamilyDisplayState } from '../shared/types';
import { closeSheet, panelShown, repaintPanel, showPanel, type SheetPanel } from './calTouch';
import { ctx } from './ctx';
import { esc } from './dom';
import { memberStyle } from './widgets/kids';

/** Sends the redemption; resolves true when the server took it. */
export type RedeemSend = (rewardId: string, memberId: string) => Promise<boolean>;

/** How long "done" stays before the sheet closes. */
const DONE_MS = 4000;

type Step = { at: 'who' } | { at: 'confirm'; memberId: string } | { at: 'busy'; memberId: string } | { at: 'done'; memberId: string } | { at: 'fail'; memberId: string };

/** Open the sheet for `rewardId` of `f`. */
export function openRedeem(f: FamilyDisplayState, rewardId: string, send: RedeemSend): void {
  const reward = f.rewards?.find((r) => r.id === rewardId);
  if (!reward || !f.redeem) return;
  const kids = f.members.filter((m) => m.points !== null);
  let step: Step = { at: 'who' };
  const { t } = ctx;
  const nameOf = (id: string) => kids.find((m) => m.id === id)?.name ?? '';
  const head = `<h2 class="cs-title"><span class="em">${esc(reward.emoji || '🎁')}</span>${esc(reward.title)}</h2><div class="cs-rd-cost">${reward.cost} ⭐</div>`;
  const html = (): string => {
    if (step.at === 'who') {
      const rows = kids.map((m) => {
        const have = Math.max(0, m.points ?? 0);
        const ok = have >= reward.cost;
        const note = ok ? `${have} ⭐` : t('kidsStarsLeft', { n: reward.cost - have });
        return `<button type="button" class="cs-rd-kid${ok ? '' : ' is-short'}" style="${memberStyle(m.color)}"${ok ? ` data-rd-kid="${esc(m.id)}"` : ' disabled'}><span class="cs-rd-av">${esc(m.avatar || m.initials || m.name.slice(0, 1))}</span><span class="cs-rd-name">${esc(m.name)}</span><span class="cs-rd-note">${esc(note)}</span></button>`;
      }).join('');
      return `<div class="cs-rd">${head}<div class="cs-rd-q">${esc(t('kidsRedeemWho'))}</div><div class="cs-rd-kids">${rows}</div></div>`;
    }
    const name = nameOf(step.memberId);
    if (step.at === 'done') return `<div class="cs-rd is-done">${head}<div class="cs-rd-big">🎉</div><div class="cs-rd-q">${esc(t('kidsRedeemDone', { name, reward: reward.title }))}</div></div>`;
    if (step.at === 'fail') return `<div class="cs-rd">${head}<div class="cs-rd-q">${esc(t('kidsRedeemFail'))}</div><div class="cs-rd-btns"><button type="button" class="cs-rd-btn" data-rd="close">${esc(t('kidsRedeemNo'))}</button></div></div>`;
    const busy = step.at === 'busy';
    return `<div class="cs-rd">${head}<div class="cs-rd-q">${esc(t('kidsRedeemAsk', { name, n: reward.cost, reward: reward.title }))}</div>`
      + `<div class="cs-rd-btns"><button type="button" class="cs-rd-btn" data-rd="back"${busy ? ' disabled' : ''}>${esc(t('kidsRedeemNo'))}</button>`
      + `<button type="button" class="cs-rd-btn is-yes" data-rd="yes"${busy ? ' disabled' : ''}>${esc(t('kidsRedeemYes'))}</button></div></div>`;
  };
  const go = (s: Step) => {
    if (!panelShown(panel)) return;
    step = s;
    repaintPanel();
    // done: the sheet goes by itself after a moment
    if (s.at === 'done') setTimeout(() => {
      if (panelShown(panel) && step === s) closeSheet();
    }, DONE_MS);
  };
  const panel: SheetPanel = {
    cls: 'cs-rd-card',
    html,
    tap: (el) => {
      const kid = el.closest<HTMLElement>('[data-rd-kid]');
      if (kid && step.at === 'who') {
        go({ at: 'confirm', memberId: kid.dataset.rdKid || '' });
        return true;
      }
      const b = el.closest<HTMLElement>('[data-rd]')?.dataset.rd;
      if (b === 'close') {
        closeSheet();
        return true;
      }
      if (b === 'back' && step.at === 'confirm') {
        go({ at: 'who' });
        return true;
      }
      if (b === 'yes' && step.at === 'confirm') {
        const memberId = step.memberId;
        go({ at: 'busy', memberId });
        void send(reward.id, memberId).then(
          (ok) => go(ok ? { at: 'done', memberId } : { at: 'fail', memberId }),
          () => go({ at: 'fail', memberId }),
        );
        return true;
      }
      return false;
    },
  };
  showPanel(panel);
}
