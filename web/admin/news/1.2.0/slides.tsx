import type { NewsSlide } from '../index';
import { Ready } from '../Ready';
import { CloudsBehind, StarsToMoney } from './drawings';

export const slides: NewsSlide[] = [
  { id: 'money', feature: 'family', screen: 'preset=canvas&shot=allowance&moneyOwed=0&photo=hills', to: { page: 'family', anchor: 'fam-money' } },
  { id: 'stars', feature: 'family', picture: () => <StarsToMoney /> },
  { id: 'clouds', feature: 'ambientVideo', to: { page: 'background', anchor: 'bg-ambient' }, picture: () => <CloudsBehind /> },
  { id: 'ready', closing: true, picture: () => <Ready /> },
];
