import type { NewsSlide } from '../index';
import { Ready } from '../Ready';
import { Papers, PhoneLists, Tools } from './drawings';

export const slides: NewsSlide[] = [
  { id: 'lists', feature: 'ownLists', picture: () => <PhoneLists />, to: { page: 'family', anchor: 'fam-people', feature: 'familyAccess' } },
  { id: 'eink', edition: 'self-hosted', feature: 'eink', picture: () => <Papers />, to: { page: 'eink' } },
  { id: 'einkCloud', edition: 'cloud', feature: 'eink', picture: () => <Papers />, to: { page: 'eink' } },
  { id: 'assistants', feature: 'mcp', picture: () => <Tools />, to: { page: 'assistants' } },
  { id: 'ready', closing: true, picture: () => <Ready /> },
];
