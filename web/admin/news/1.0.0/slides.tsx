import { hasFeature } from '../../caps';
import type { NewsSlide } from '../index';
import { NewsScreen } from '../NewsScreen';
import { Ready } from '../Ready';
import { Around, OwnMenu, Paper, Tidy } from './drawings';

export const slides: NewsSlide[] = [
  { id: 'story', picture: (p) => <Tidy {...p} /> },
  { id: 'menu', picture: (p) => <OwnMenu {...p} />, to: { page: 'menu' } },
  { id: 'touch', feature: 'touchActions', screen: 'touch=1&touchMore=all&timers=1&photo=drawn&touchIdle=900000&play=touch', to: { page: 'screen', anchor: 'scr-touch' } },
  { id: 'events', edition: 'self-hosted', feature: 'calendarWriteAccounts', points: [undefined, 'caldav', 'eventImport'], screen: 'touch=1&photo=drawn&touchIdle=900000&play=event', to: { page: 'calendars', anchor: 'cal-sources' } },
  { id: 'eventsCloud', edition: 'cloud', feature: 'calendarWrite', points: ['caldav', undefined, 'eventImport'], screen: 'touch=1&photo=drawn&touchIdle=900000&play=event', to: { page: 'calendars', anchor: 'cal-sources' } },
  { id: 'lists', feature: 'ownLists', screen: 'preset=canvas&shot=shopList&touch=1&photo=hills&play=list', to: { page: 'todo', anchor: 'todo-lists' } },
  { id: 'home', feature: 'timetable', points: [undefined, 'bins', 'timers'], screen: 'preset=canvas&shot=atHome&touch=1&photo=drawn', to: { page: 'family', anchor: 'fam-timetable' } },
  { id: 'photos', feature: ['immich', 'photoFolders'], points: ['immich', 'photoFolders', 'photoFolders'], screen: 'preset=photoFrame&photo=moving&transition=fade', to: { page: 'background', anchor: 'bg-photos' } },
  { id: 'tells', points: ['weatherWarnings', 'reminders', 'watch'], screen: 'preset=canvas&shot=warned&warn=orange&air=1&announce=reminder&photo=hills', now: true, to: { page: 'alerts', anchor: 'al-reminders' } },
  { id: 'everybody', screen: 'preset=simpleDay&contrast=1&dayLater=1&photo=drawn', to: { page: 'layout', anchor: 'layout-presets' } },
  { id: 'ha', feature: 'homeassistant', points: [undefined, 'haIntegration', 'mqtt'], picture: () => <Around />, to: { page: 'connections' } },
  { id: 'assistants', edition: 'cloud', feature: 'mcp', picture: () => <Around cloud />, to: { page: 'assistants' } },
  {
    id: 'places',
    edition: 'self-hosted',
    points: ['eink'],
    picture: (p) => (hasFeature(p.caps, 'eink') ? <Paper /> : <NewsScreen query="photo=drawn" />),
    to: { page: 'eink', feature: 'eink' },
  },
  { id: 'outage', edition: 'cloud', screen: 'photo=drawn' },
  { id: 'ready', closing: true, picture: () => <Ready /> },
];
