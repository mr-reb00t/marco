import type {
  AdminNote,
  WifiSavedResponse,
  AdminVideo,
  VideoUploadResult,
  HaStatistic,
  HookValueInfo,
  TokenScope,
  TouchPinInfo,
  TestWidgetResponse,
  WidgetType,
  TestPricesResponse,
  TestCommuteResponse,
  CommuteMode,
  PrivacyChangeResponse,
  PrivacyRequest,
  PrivacyResponse,
  ActivityResponse,
  AdminPhoto,
  PhotoConflictPolicy,
  PhotoNameCheck,
  PhotoUploadResult,
  AdminStatus,
  SourceRefreshResponse,
  AnnounceRequest,
  AnnounceResponse,
  AnnouncementsResponse,
  DoorbellRequest,
  DoorbellResponse,
  ApiTokenCreated,
  ApiTokenInfo,
  AuthMeResponse,
  TwoFactorStatus,
  TwoFactorSetup,
  RecoveryCodesResponse,
  TwoFactorLoginResponse,
  AccountSessionsResponse,
  AccountGoogleStatus,
  BackupInfo,
  HistoryChanges,
  HistoryResponse,
  RestorePreview,
  BirthdayCsvResult,
  CaldavAccount,
  CaldavCalendarItem,
  CaldavConnectRequest,
  CaldavConnectResponse,
  CalendarFeedInfo,
  CalendarWriteState,
  DashboardResponse,
  DisplayCommandRequest,
  DisplaysResponse,
  DisplayShowRequest,
  DisplayLink,
  DisplayLinksResponse,
  DevicesResponse,
  PairClaimRequest,
  PairClaimResponse,
  GeocodeResponse,
  HaAdminActionRequest,
  PairedDevice,
  EventsPreviewRequest,
  FamilyAdminState,
  FamilyAccessCodeResponse,
  FamilyAccessLinkResponse,
  FamilyAccessListResponse,
  FamilyAccessPerson,
  FamilyAccessPersonRequest,
  EventsPreviewResponse,
  ExportBundle,
  ImportApplyRequest,
  ImportPreview,
  ScreenProfile,
  SetupCompleteResponse,
  SetupRequest,
  SetupStatus,
  StoredConfig,
  SaveConfigRequest,
  CountdownsResponse,
  GoogleAccount,
  HealthResponse,
  HouseholdInfo,
  GoogleCalendarListItem,
  MicrosoftAccount,
  SpotifyAppRequest,
  SpotifyFinishResponse,
  SpotifyNowResponse,
  SpotifyRemoveResponse,
  SpotifyStatus,
  MicrosoftCalendarListItem,
  ListKind,
  ListOp,
  ListOpsResponse,
  ListsState,
  MealChoice,
  MealIngredients,
  MicrosoftTodoListItem,
  OwnList,
  TodoistProjectItem,
  TodoistStatus,
  TodoistTokenRequest,
  HaAdminHistory, HaEntity, HaLiveStatus, HaSlim,
  TestHomeAssistantResponse,
  WeatherKeyStatus,
  AiConfig,
  AiKeyStatus,
  AiTestResult,
  EventDraft,
  EventImportRequest,
  EventImportResult,
  EventImportSaved,
  EventImportState,
  CommuteKeyStatus,
  WeatherPreviewRequest,
  WeatherPreviewResponse,
  EinkStatus,
  MqttConfig,
  MqttStatus,
  PhotoFolder,
  PhotoFolderBrowse,
  PhotoFoldersStatus,
  TestPhotoFolderResponse,
  TestImmichResponse,
  ImmichKeyStatus,
  ImmichAlbum,
  ImmichAlbumVideo,
  ImmichStatus,
  MealieStatus,
  NoticesStatus,
  NoticesTestRequest,
  NoticesTestResponse,
  WarningAreasResponse,
  WarningsStatus,
  WebhookStatus,
  MealieTokenStatus,
  TestMealieResponse,
  CameraCredentialsStatus,
  TestCameraRequest,
  TestCameraResponse,
  TestIcsResponse,
  TestRssResponse,
  GoogleTaskListItem,
  UpdateInfo,
  UpdateSettings,
  FeedbackRequest,
  FeedbackResponse,
  CoinSearchResult, CommunityDesignResponse, CommunityDesignsResponse, CurrencyListResult, DataPreviewRequest, DataPreviewResponse, SportsLeaguesResult, SportsTeamsResult, StocksKeyStatus, SymbolSearchResult,
} from '../shared/types';
import { getLang } from './i18n';
import { forgetData, forgetFiles } from '../shared/kept';
import { apiErrorCode, apiErrorMessage, type ApiErrorCode } from './apiErrors';

export class ApiError extends Error {
  status: number;
  body: unknown;
  /** Known error code from the body (apiErrors.ts), '' when there is none. */
  code: ApiErrorCode | '';
  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.status = status;
    this.body = body;
    this.code = apiErrorCode(body);
  }
}

/** Fired on any 401 so the app can drop back to the login screen. */
export const UNAUTHORIZED_EVENT = 'admin:unauthorized';

/** `stepUp401`: a 401 with code 'reauth' asks for a recent sign-in for this one change (Marco Cloud's account
 *  settings); the session itself is fine, so the admin stays where it is and the caller shows the message. */
async function request<T>(method: string, url: string, body?: unknown, opts: { silent401?: boolean; stepUp401?: boolean; headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Requested-With': 'fetch', ...(opts.headers ?? {}) };
  let payload: string | undefined;
  if (method !== 'GET') {
    // Every mutating call is JSON (server CSRF check relies on the content type).
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body ?? {});
  }
  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin', signal: opts.signal });
  } catch (e) {
    throw new ApiError(0, 'network');
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const stepUp = opts.stepUp401 && (data as { code?: unknown } | null)?.code === 'reauth';
    if (res.status === 401 && !opts.silent401 && !stepUp) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    throw new ApiError(res.status, apiErrorMessage(res.status, data), data);
  }
  return data as T;
}

function isConfig(x: any): x is StoredConfig {
  return x && typeof x === 'object' && x.calendar && Array.isArray(x.screens) && typeof x.revision === 'number';
}

const q = (params: Record<string, string | number | undefined | null>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
};

/** Signing out also takes what the screens opened in this browser kept. */
function forgetScreens(): Promise<void> {
  forgetData();
  return forgetFiles();
}

export const api = {
  health: () => request<HealthResponse>('GET', '/api/health', undefined, { silent401: true }),
  me: () => request<AuthMeResponse>('GET', '/api/auth/me', undefined, { silent401: true }),
  login: (password: string) => request<unknown>('POST', '/api/auth/login', { password }, { silent401: true }),
  logout: () => forgetScreens().then(() => request<unknown>('POST', '/api/auth/logout', {}, { silent401: true })),
  logoutAll: () => forgetScreens().then(() => request<unknown>('POST', '/api/auth/logout-all', {}, { silent401: true })),
  // Two-step sign-in (features.twoFactor). The sign-in step answers 401 for a wrong code, not for an expired session.
  login2fa: (code: string) => request<TwoFactorLoginResponse>('POST', '/api/auth/2fa', { code }, { silent401: true }),
  twoFactorStatus: () => request<TwoFactorStatus>('GET', '/api/admin/2fa'),
  twoFactorSetup: (password?: string) => request<TwoFactorSetup>('POST', '/api/admin/2fa/setup', password ? { password } : {}),
  twoFactorEnable: (code: string) => request<RecoveryCodesResponse>('POST', '/api/admin/2fa/enable', { code }),
  twoFactorDisable: (proof: { password?: string; code?: string }) => request<{ ok: true }>('POST', '/api/admin/2fa/disable', proof),
  twoFactorRecoveryCodes: (proof: { password?: string; code?: string }) =>
    request<RecoveryCodesResponse>('POST', '/api/admin/2fa/recovery-codes', proof),

  // Marco Cloud account settings (features.accountSettings), shown on the account page. Changes that need a recent
  // sign-in answer 401 { code: 'reauth' } without signing the admin out (stepUp401).
  accountPassword: (password: string, current?: string) =>
    request<{ ok: true }>('POST', '/api/account/password', current ? { current, password } : { password }, { stepUp401: true }),
  accountSessions: () => request<AccountSessionsResponse>('GET', '/api/auth/sessions'),
  accountRevokeSession: (id: string) => request<{ ok: true; current: boolean }>('DELETE', `/api/auth/sessions/${encodeURIComponent(id)}`),
  accountGoogle: () => request<AccountGoogleStatus>('GET', '/api/account/google'),
  accountGoogleDisconnect: () => request<{ ok: true; removed: boolean }>('POST', '/api/account/google/disconnect', {}),
  accountDelete: (password: string) => request<{ ok: true; next?: string }>('POST', '/api/account/delete', { password }),
  accountDeleteByEmail: () => request<{ ok: true }>('POST', '/api/account/delete/start', {}),
  accountTwoFactorStatus: () => request<TwoFactorStatus>('GET', '/api/account/two-factor'),
  accountTwoFactorSetup: (password?: string) =>
    request<TwoFactorSetup>('POST', '/api/account/two-factor/setup', password ? { password } : {}, { stepUp401: true }),
  accountTwoFactorEnable: (code: string) => request<RecoveryCodesResponse>('POST', '/api/account/two-factor/enable', { code }),
  accountTwoFactorDisable: (proof: { password?: string; code?: string }) =>
    request<{ ok: true }>('POST', '/api/account/two-factor/disable', proof, { stepUp401: true }),
  accountTwoFactorRecoveryCodes: (proof: { password?: string; code?: string }) =>
    request<RecoveryCodesResponse>('POST', '/api/account/two-factor/recovery-codes', proof, { stepUp401: true }),

  // Marco Cloud account (features.accountMenu): the language follows the account, the household can be renamed.
  accountLang: (lang: string) => request<{ ok: true }>('POST', '/api/account/lang', { lang }),
  renameHousehold: (name: string) => request<{ ok: true; household: HouseholdInfo }>('PATCH', '/api/admin/household', { name }),
  // Marco Cloud only (features.feedback): help and feedback form, mailed to the team with the signed in email as reply-to.
  sendFeedback: (body: FeedbackRequest) => request<FeedbackResponse>('POST', '/api/admin/feedback', body),

  // First-run setup wizard (no session yet; the optional setup token travels in x-setup-token).
  setupStatus: (token?: string) =>
    request<SetupStatus>('GET', '/api/setup/status', undefined, { silent401: true, headers: token ? { 'x-setup-token': token } : {} }),
  setupTestIcs: (url: string, token?: string) =>
    request<TestIcsResponse>('POST', '/api/setup/test-ics', { url }, { silent401: true, headers: token ? { 'x-setup-token': token } : {} }),
  setupComplete: (body: SetupRequest) =>
    request<SetupCompleteResponse>('POST', '/api/setup/complete', body, { silent401: true, headers: body.token ? { 'x-setup-token': body.token } : {} }),

  getConfig: () => request<StoredConfig>('GET', '/api/admin/config'),
  /** PUT the whole (v2) config. Returns the saved config (refetches if the server does not echo it).
   *  With `baseRevision` the server answers 409 conflict when the config was saved since that revision. */
  async saveConfig(body: SaveConfigRequest): Promise<StoredConfig> {
    const res = await request<any>('PUT', '/api/admin/config', body);
    if (isConfig(res)) return res;
    if (res && isConfig(res.config)) return res.config;
    return api.getConfig();
  },
  // 401 here means "wrong current password", not an expired session.
  changePassword: (current: string, next: string) =>
    request<unknown>('PUT', '/api/admin/password', { current, next }, { silent401: true }),

  googleAccounts: () => request<GoogleAccount[]>('GET', '/api/admin/google/accounts'),
  removeGoogleAccount: (email: string) =>
    request<unknown>('DELETE', `/api/admin/google/accounts/${encodeURIComponent(email)}`),
  // Google Tasks lists of a linked account (the To-do page). 409 google_tasks_reconnect / google_tasks_api_off.
  googleTaskLists: (account: string) =>
    request<GoogleTaskListItem[]>('GET', `/api/admin/google/task-lists?account=${encodeURIComponent(account)}`),
  googleCalendars: (account: string) =>
    request<GoogleCalendarListItem[]>('GET', `/api/admin/google/calendars?account=${encodeURIComponent(account)}`),

  // Marco Cloud only (features.microsoftCalendar): Outlook.com, Hotmail and Microsoft 365 calendars.
  microsoftAccounts: () => request<MicrosoftAccount[]>('GET', '/api/admin/microsoft/accounts'),
  removeMicrosoftAccount: (email: string) =>
    request<unknown>('DELETE', `/api/admin/microsoft/accounts/${encodeURIComponent(email)}`),
  microsoftCalendars: (account: string) =>
    request<MicrosoftCalendarListItem[]>('GET', `/api/admin/microsoft/calendars?account=${encodeURIComponent(account)}`),
  // Microsoft To Do lists of a linked account (the To-do page). 409 microsoft_tasks_reconnect: connect it again.
  microsoftTodoLists: (account: string) =>
    request<MicrosoftTodoListItem[]>('GET', `/api/admin/microsoft/todo-lists?account=${encodeURIComponent(account)}`),

  // CalDAV accounts (features.caldav, C4): iCloud, Fastmail, Nextcloud… The password is write-only. 400 caldav_credentials,
  // caldav_address, caldav_redirected { to }, caldav_not_found, caldav_too_many; 502 caldav_unavailable
  caldavAccounts: () => request<CaldavAccount[]>('GET', '/api/admin/caldav/accounts'),
  caldavConnect: (body: CaldavConnectRequest) => request<CaldavConnectResponse>('POST', '/api/admin/caldav/connect', body),
  caldavCalendars: (account: string) => request<CaldavCalendarItem[]>('GET', `/api/admin/caldav/calendars?account=${encodeURIComponent(account)}`),
  removeCaldavAccount: (id: string) => request<unknown>('DELETE', `/api/admin/caldav/accounts/${encodeURIComponent(id)}`),
  /** B1: can each saved calendar with `write` on be written now, by source id */
  calendarWrite: () => request<Record<string, CalendarWriteState>>('GET', '/api/admin/calendar-write'),
  // the private iCal link of Marco's own calendar (features.calendarFeed, B6)
  calendarFeed: () => request<CalendarFeedInfo>('GET', '/api/admin/calendar-feed'),
  /** makes the link, or a new one (the old one stops) */
  newCalendarFeed: () => request<CalendarFeedInfo>('POST', '/api/admin/calendar-feed', {}),
  setCalendarFeed: (include: CalendarFeedInfo['include']) => request<CalendarFeedInfo>('PATCH', '/api/admin/calendar-feed', { include }),
  removeCalendarFeed: () => request<unknown>('DELETE', '/api/admin/calendar-feed'),

  // The household's own lists (features.ownLists): saved at once, never with the config (web/admin/lists.ts). With `rev`
  // the server answers when they change (at most 25 s).
  lists: (rev = '', signal?: AbortSignal) => request<ListsState>('GET', `/api/admin/lists${q({ rev })}`, undefined, { signal }),
  listOps: (body: { ops: ListOp[] }, signal?: AbortSignal) => request<ListOpsResponse>('POST', '/api/admin/lists/ops', body, { signal }),
  listMeals: () => request<{ meals: MealChoice[] }>('GET', '/api/admin/lists/meals'),
  listMealItems: (body: { list: string; meals: string[] }) => request<{ meals: MealIngredients[] }>('POST', '/api/admin/lists/meals/items', body),
  // 409 already_added: some of these meals are on a list already; `again` adds them anyway
  addListMeals: (body: { list: string; meals: { key: string; items: { text: string; qty?: number; unit?: string }[] }[]; again?: boolean }) =>
    request<{ ok: true; n: number; full?: boolean; state: ListsState }>('POST', '/api/admin/lists/meals/add', body),
  createList: (body: { name: string; kind: ListKind; emoji: string; family: boolean }) =>
    request<{ board: OwnList; state: ListsState }>('POST', '/api/admin/lists/boards', body),
  updateList: (id: string, body: { name?: string; emoji?: string; family?: boolean }) =>
    request<{ ok: true; state: ListsState }>('PATCH', `/api/admin/lists/boards/${encodeURIComponent(id)}`, body),
  deleteList: (id: string) => request<{ ok: true; state: ListsState }>('DELETE', `/api/admin/lists/boards/${encodeURIComponent(id)}`),

  // Todoist (#56): one account per household, linked with its API token (write-only: tried at Todoist, then stored)
  todoist: () => request<TodoistStatus>('GET', '/api/admin/todoist'),
  /** '' removes the token. 400 invalid_token: Todoist refused it; 502 todoist_unavailable: Todoist did not answer */
  setTodoistToken: (body: TodoistTokenRequest) => request<TodoistStatus>('PUT', '/api/admin/todoist/token', body),
  // 404 todoist_not_linked, 409 todoist_reconnect: the token no longer works
  todoistProjects: () => request<TodoistProjectItem[]>('GET', '/api/admin/todoist/projects'),

  // "Now playing" (features.spotify): the household's own Spotify app (the secret is write-only) and its accounts
  spotify: () => request<SpotifyStatus>('GET', '/api/admin/spotify'),
  /** '' clientId removes the app and every account; an empty clientSecret keeps the stored one */
  setSpotifyApp: (body: SpotifyAppRequest) => request<SpotifyStatus>('PUT', '/api/admin/spotify/app', body),
  /** paste mode: the address the browser landed on after allowing access */
  finishSpotify: (url: string) => request<SpotifyFinishResponse>('POST', '/api/admin/spotify/finish', { url }),
  spotifyNow: (id: string) => request<SpotifyNowResponse>('GET', `/api/admin/spotify/accounts/${encodeURIComponent(id)}/now`),
  removeSpotifyAccount: (id: string) => request<SpotifyRemoveResponse>('DELETE', `/api/admin/spotify/accounts/${encodeURIComponent(id)}`),

  testIcs: (url: string, insecureTls?: boolean) =>
    request<TestIcsResponse>('POST', '/api/admin/test/ics', insecureTls ? { url, insecureTls: true } : { url }),
  testRss: (url: string) => request<TestRssResponse>('POST', '/api/admin/test/rss', { url }),
  testWidget: (type: WidgetType, url: string) => request<TestWidgetResponse>('POST', '/api/admin/test/widget', { type, url }),
  testPrices: (zone: string, grid = '') => request<TestPricesResponse>('POST', '/api/admin/test/prices', grid ? { zone, grid } : { zone }),
  pricesToken: () => request<WeatherKeyStatus>('GET', '/api/admin/prices/token'),
  setPricesToken: (token: string) => request<WeatherKeyStatus & { checked?: boolean }>('PUT', '/api/admin/prices/token', { token }),
  testCommute: (origin: string, destination: string, mode: CommuteMode = 'driving') =>
    request<TestCommuteResponse>('POST', '/api/admin/test/commute', { origin, destination, mode }),
  // weather warnings, reminders and the watch (features.weatherWarnings, reminders, watch)
  warningsStatus: () => request<WarningsStatus>('GET', `/api/admin/notices/warnings?lang=${getLang()}`),
  warningAreas: (country = '') => request<WarningAreasResponse>('GET', `/api/admin/notices/areas${country ? `?country=${encodeURIComponent(country)}` : ''}`),
  noticesStatus: () => request<NoticesStatus>('GET', '/api/admin/notices/status'),
  /** '' removes it; `secret` (to check the signature) only comes in this answer */
  saveWebhook: (url: string) => request<WebhookStatus>('PUT', '/api/admin/notices/webhook', { url }),
  testNotice: (body: NoticesTestRequest) => request<NoticesTestResponse>('POST', '/api/admin/notices/test', body),
  commuteKey: () => request<CommuteKeyStatus>('GET', '/api/admin/commute/key'),
  setCommuteKey: (key: string) => request<CommuteKeyStatus>('PUT', '/api/admin/commute/key', { key }),
  testHomeAssistant: (url: string, token?: string) =>
    request<TestHomeAssistantResponse>('POST', '/api/admin/test/homeassistant', token ? { url, token } : { url }),
  /** Entities of one domain or several (the builder: grouped by area, with the builder attributes). */
  haEntities: (domain: string | readonly string[]) =>
    request<HaEntity[]>('GET', `/api/admin/homeassistant/entities?domain=${encodeURIComponent((Array.isArray(domain) ? domain : [domain]).join(','))}`),
  haStatus: () => request<HaLiveStatus>('GET', '/api/admin/homeassistant/status'),
  /** Slim states of up to 80 entities (the builder's preview of items not saved yet). */
  haSlim: (entities: string[]) => request<{ conn: 'ok' | 'down'; states: Record<string, HaSlim & { at: number; st?: string }> }>('POST', '/api/admin/homeassistant/slim', { entities }),
  /** The value of a Estadística card for the builder's preview (the screens' cache). */
  haStatistic: (entity: string, stat: string, period: string) =>
    request<HaStatistic>('GET', `/api/admin/homeassistant/statistic?entity=${encodeURIComponent(entity)}&stat=${encodeURIComponent(stat)}&period=${encodeURIComponent(period)}`),
  haHistory: (entities: string[], period: string) =>
    request<HaAdminHistory>('GET', `/api/admin/homeassistant/history?entity=${encodeURIComponent(entities.join(','))}&period=${encodeURIComponent(period)}`),
  // the token is tied to the URL typed next to it (the server sends it nowhere else)
  setHaToken: (token: string, url?: string) => request<unknown>('PUT', '/api/admin/homeassistant/token', url ? { token, url } : { token }),
  /** The builder's Probar button: one control of a card on Home Assistant (the same allowlist as the screens). */
  haAction: (body: HaAdminActionRequest) => request<{ ok: true }>('POST', '/api/admin/homeassistant/action', body),
  /** Test ring (or dismiss) with the draft settings: the screens show the camera as the webhook would. */
  doorbell: (body: DoorbellRequest) => request<DoorbellResponse>('POST', '/api/admin/doorbell', body),
  // Photo folders, MQTT and the e-ink image (self-hosted, server/routes/sources.js): passwords are write-only
  photoFolders: () => request<PhotoFoldersStatus>('GET', '/api/admin/photo-folders'),
  browsePhotoFolder: (path: string) => request<PhotoFolderBrowse>('GET', `/api/admin/photo-folders/browse?path=${encodeURIComponent(path)}`),
  testPhotoFolder: (body: Partial<PhotoFolder> & { password?: string }) => request<TestPhotoFolderResponse>('POST', '/api/admin/photo-folders/test', body),
  setPhotoFolderPassword: (id: string, body: { password: string; url: string; user: string }) => request<{ set: boolean }>('PUT', `/api/admin/photo-folders/${encodeURIComponent(id)}/password`, body),
  scanPhotoFolder: (id: string) => request<PhotoFoldersStatus>('POST', `/api/admin/photo-folders/${encodeURIComponent(id)}/scan`),
  clearPhotoFolderCache: () => request<{ ok: boolean; freed: number }>('DELETE', '/api/admin/photo-folders/cache'),
  mqtt: () => request<MqttStatus>('GET', '/api/admin/mqtt'),
  testMqtt: (body: MqttConfig & { password?: string }) => request<{ ok: boolean; error?: string }>('POST', '/api/admin/mqtt/test', body),
  setMqttPassword: (body: { password: string; host: string; port: number; tls: boolean; user: string }) => request<MqttStatus>('PUT', '/api/admin/mqtt/password', body),
  eink: () => request<EinkStatus>('GET', '/api/admin/eink'),
  newEinkKey: (screenId: string) => request<EinkStatus>('POST', `/api/admin/eink/${encodeURIComponent(screenId)}/key`),
  removeEinkKey: (screenId: string) => request<EinkStatus>('DELETE', `/api/admin/eink/${encodeURIComponent(screenId)}/key`),
  // Immich (self-hosted, features.immich): the key is write-only
  testImmich: (body: { url?: string; key?: string; insecureTls?: boolean }) => request<TestImmichResponse>('POST', '/api/admin/test/immich', body),
  immichKey: () => request<ImmichKeyStatus>('GET', '/api/admin/immich/key'),
  /** '' removes the key; a key Immich refuses answers 400 invalid_key. `url`: the address it is for (the saved one without it) */
  setImmichKey: (key: string, url?: string) => request<ImmichKeyStatus>('PUT', '/api/admin/immich/key', { key, ...(url ? { url } : {}) }),
  immichAlbums: () => request<ImmichAlbum[]>('GET', '/api/admin/immich/albums'),
  /** The videos of one album, to choose the one behind the calendar */
  immichAlbumVideos: (id: string) => request<ImmichAlbumVideo[]>('GET', `/api/admin/immich/albums/${encodeURIComponent(id)}/videos`),
  immichStatus: () => request<ImmichStatus>('GET', '/api/admin/immich/status'),
  refreshImmich: () => request<ImmichStatus>('POST', '/api/admin/immich/refresh'),
  clearImmichCache: () => request<{ ok: boolean; freed: number }>('DELETE', '/api/admin/immich/cache'),
  // Mealie (self-hosted, features.mealie): the token is write-only and tied to the address it is saved for
  testMealie: (body: { url?: string; token?: string }) => request<TestMealieResponse>('POST', '/api/admin/test/mealie', body),
  mealieToken: () => request<MealieTokenStatus>('GET', '/api/admin/mealie/token'),
  /** '' removes the token; one Mealie refuses answers 400 invalid_token */
  setMealieToken: (token: string, url?: string) => request<MealieTokenStatus>('PUT', '/api/admin/mealie/token', { token, ...(url ? { url } : {}) }),
  mealieStatus: () => request<MealieStatus>('GET', '/api/admin/mealie/status'),
  refreshMealie: () => request<MealieStatus>('POST', '/api/admin/mealie/refresh'),
  weatherKey: () => request<WeatherKeyStatus>('GET', '/api/admin/weather/key'),
  /** The weather of places not saved yet (the preview of a screen's place or a card's), by placeKey. */
  weatherPreview: (body: WeatherPreviewRequest) => request<WeatherPreviewResponse>('POST', '/api/admin/weather/preview', body),
  /** '' removes the key; a key the provider refuses answers 400 key_invalid */
  setWeatherKey: (key: string) => request<WeatherKeyStatus>('PUT', '/api/admin/weather/key', { key }),

  photos: () => request<AdminPhoto[]>('GET', '/api/admin/photos'),
  // Cámaras (#57, features.cameras): the password is write-only and tied to the camera's address
  cameraCredentials: () => request<CameraCredentialsStatus>('GET', '/api/admin/cameras/credentials'),
  /** '' and '' remove them */
  setCameraCredentials: (id: string, username: string, password: string) =>
    request<{ set: boolean; username: string; otherUrl: boolean }>('PUT', `/api/admin/cameras/${encodeURIComponent(id)}/credentials`, { username, password }),
  testCamera: (body: TestCameraRequest) => request<TestCameraResponse>('POST', '/api/admin/cameras/test', body),
  // Vídeos (self-hosted only, features.videos)
  videos: () => request<AdminVideo[]>('GET', '/api/admin/videos'),
  deleteVideo: (name: string) => request<unknown>('DELETE', `/api/admin/videos/${encodeURIComponent(name)}`),
  deletePhoto: (file: string) => request<unknown>('DELETE', `/api/admin/photos/${encodeURIComponent(file)}`),
  checkPhotoNames: (names: string[]) => request<{ results: PhotoNameCheck[] }>('POST', '/api/admin/photos/check', { names }),
  setPhotoFocus: (file: string, focusX: number, focusY: number) =>
    request<AdminPhoto>('PATCH', `/api/admin/photos/${encodeURIComponent(file)}`, { focusX, focusY }),
  setPhotoHidden: (file: string, hidden: boolean) =>
    request<AdminPhoto>('PATCH', `/api/admin/photos/${encodeURIComponent(file)}`, { hidden }),
  setPhotosHidden: (files: string[], hidden: boolean) =>
    request<{ ok: boolean; updated: string[]; missing: string[]; total: number; inRotation: number }>('POST', '/api/admin/photos/visibility', { files, hidden }),
  refreshDisplays: (screens?: string[]) => request<unknown>('POST', '/api/admin/refresh-displays', screens?.length ? { screens } : {}),
  status: () => request<AdminStatus>('GET', '/api/admin/status'),
  refreshSources: (sourceId?: string) =>
    request<SourceRefreshResponse>('POST', '/api/admin/status/refresh', sourceId ? { sourceId } : {}),

  // ---- v2 (docs/ARCHITECTURE.md) ----
  dashboard: () => request<DashboardResponse>('GET', '/api/admin/dashboard'),
  // updates (self-hosted, features.updates)
  updateInfo: () => request<UpdateInfo>('GET', '/api/admin/update'),
  updateSettings: (patch: Partial<UpdateSettings>) => request<UpdateInfo>('PUT', '/api/admin/update/settings', patch),
  updateCheck: () => request<UpdateInfo>('POST', '/api/admin/update/check'),
  updateApply: () => request<UpdateInfo>('POST', '/api/admin/update/apply'),
  screenTemplate: (name: string) => request<ScreenProfile>('GET', `/api/admin/screens/template${q({ name })}`),
  displays: () => request<DisplaysResponse>('GET', '/api/admin/displays'),
  // privacy mode per screen (features.privacy; docs/API.md)
  privacy: () => request<PrivacyResponse>('GET', '/api/admin/privacy'),
  setPrivacy: (body: PrivacyRequest) => request<PrivacyChangeResponse>('POST', '/api/admin/privacy', body),
  displayCommand: (body: DisplayCommandRequest) => request<{ ok: true; delivered: number }>('POST', '/api/admin/displays/command', body),
  /** what a screen or carousel shows instead of its own (`screen` null: back to it) */
  displayShow: (body: DisplayShowRequest) => request<{ ok: true; showing: string | null; delivered: number }>('POST', '/api/admin/displays/show', body),
  forgetDisplay: (clientId: string) => request<{ ok: true }>('DELETE', `/api/admin/displays/${encodeURIComponent(clientId)}`),

  // ---- display access: private links, paired devices, pairing (docs/API.md "Display access") ----
  displayLinks: () => request<DisplayLinksResponse>('GET', '/api/admin/display-links'),
  regenerateLink: (screenId: string) => request<{ link: DisplayLink }>('POST', `/api/admin/display-links/${encodeURIComponent(screenId)}/regenerate`, {}),
  devices: () => request<DevicesResponse>('GET', '/api/admin/devices'),
  updateDevice: (id: string, body: { name?: string; screenId?: string }) => request<{ device: PairedDevice }>('PATCH', `/api/admin/devices/${encodeURIComponent(id)}`, body),
  revokeDevice: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/devices/${encodeURIComponent(id)}`),
  claimPairing: (body: PairClaimRequest) => request<PairClaimResponse>('POST', '/api/admin/pair/claim', body),
  // Place search through the server (the setup wizard sends its setup token, there is no session yet).
  geocode: (query: string, lang: string, setupToken?: string) =>
    request<GeocodeResponse>('GET', `/api/admin/geocode${q({ q: query, lang })}`, undefined, setupToken ? { headers: { 'x-setup-token': setupToken }, silent401: true } : {}),

  // ---- the household cards (server/routes/house.js): the guest wifi's passwords, the notes, the bin reminder now ----
  wifi: () => request<WifiSavedResponse>('GET', '/api/admin/wifi'),
  setWifi: (ssid: string, password: string) => request<WifiSavedResponse>('PUT', '/api/admin/wifi', { ssid, password }),
  notes: () => request<{ notes: AdminNote[] }>('GET', '/api/admin/notes'),
  addNote: (body: { name: string; text: string }) => request<{ note: AdminNote }>('POST', '/api/admin/notes', body),
  putNote: (id: string, body: { name?: string; text?: string; clear?: boolean }) => request<{ note: AdminNote }>('PUT', `/api/admin/notes/${encodeURIComponent(id)}`, body),
  deleteNote: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/notes/${encodeURIComponent(id)}`),
  testBins: () => request<{ ok: true; delivered: number }>('POST', '/api/admin/bins/test', {}),

  // ---- Familia: what was done, stars, the family link (server/routes/family.js) ----
  family: () => request<FamilyAdminState>('GET', '/api/admin/family'),
  familyToggle: (body: { choreId: string; done: boolean; date?: string; memberId?: string }) => request<{ ok: true; state: FamilyAdminState }>('POST', '/api/admin/family/toggle', body),
  /** A parent's change (#53): skip or unskip today's (a routine: on `date`), give a turn, say a chore is ready again. */
  familyChore: (body: { choreId: string; action: 'skip' | 'unskip' | 'turn' | 'ready'; date?: string; memberId?: string }) => request<{ ok: true; state: FamilyAdminState }>('POST', '/api/admin/family/chore', body),
  familyAdjust: (body: { memberId: string; delta: number; note?: string }) => request<{ ok: true; state: FamilyAdminState }>('POST', '/api/admin/family/adjust', body),
  familyRedeem: (body: { rewardId: string; memberId: string; force?: boolean }) => request<{ ok: true; state: FamilyAdminState }>('POST', '/api/admin/family/redeem', body),
  /** #53: approve (redeem) or decline a reward a kid asked for from a phone */
  familyAnswer: (id: string, approve: boolean) =>
    request<{ ok: true; state: FamilyAdminState }>('POST', `/api/admin/family/requests/${encodeURIComponent(id)}/${approve ? 'approve' : 'decline'}`),
  familyUndo: (kind: 'redemption' | 'adjustment', id: string) =>
    request<{ ok: true; state: FamilyAdminState }>('DELETE', `/api/admin/family/${kind === 'redemption' ? 'redemptions' : 'adjustments'}/${encodeURIComponent(id)}`),
  // pocket money (#82): amounts in hundredths of the currency; `force` pays more than there is
  familyMoney: (body: { memberId: string; kind: 'add' | 'payout'; amount: number; note?: string; force?: boolean }) => request<{ ok: true; state: FamilyAdminState }>('POST', '/api/admin/family/money', body),
  familyMoneyExchange: (body: { memberId: string; stars: number }) => request<{ ok: true; state: FamilyAdminState }>('POST', '/api/admin/family/money/exchange', body),
  familyMoneyAnswer: (id: string, approve: boolean) =>
    request<{ ok: true; state: FamilyAdminState }>('POST', `/api/admin/family/money/requests/${encodeURIComponent(id)}/${approve ? 'approve' : 'decline'}`),
  familyMoneyUndo: (id: string) => request<{ ok: true; state: FamilyAdminState }>('DELETE', `/api/admin/family/money/${encodeURIComponent(id)}`),
  familyLink: () => request<{ link: FamilyAdminState['link'] }>('POST', '/api/admin/family/link', {}),
  revokeFamilyLink: () => request<{ ok: true }>('DELETE', '/api/admin/family/link'),
  /** A cropped profile photo (base64 of a small square JPEG): its id, for family.members[].photo. */
  familyPhoto: (data: string) => request<{ photo: string }>('POST', '/api/admin/family/photos', { data }),

  // ---- The PIN of the touch screens (server/touchPin.js): whether there is one, never the PIN ----
  touchPin: () => request<TouchPinInfo>('GET', '/api/admin/touch-pin'),
  setTouchPin: (pin: string) => request<TouchPinInfo>('PUT', '/api/admin/touch-pin', { pin }),
  removeTouchPin: () => request<TouchPinInfo>('DELETE', '/api/admin/touch-pin'),

  // ---- Family access: each person's own dashboard on the phone (server/routes/familyAccess.js) ----
  familyAccess: () => request<FamilyAccessListResponse>('GET', '/api/admin/family-access'),
  /** The private link comes in this answer only. */
  familyAccessCreate: (body: FamilyAccessPersonRequest) => request<FamilyAccessLinkResponse>('POST', '/api/admin/family-access', body),
  familyAccessUpdate: (id: string, body: FamilyAccessPersonRequest) => request<{ person: FamilyAccessPerson }>('PATCH', `/api/admin/family-access/${encodeURIComponent(id)}`, body),
  familyAccessLink: (id: string) => request<FamilyAccessLinkResponse>('POST', `/api/admin/family-access/${encodeURIComponent(id)}/link`, {}),
  /** Show a code for this person on one screen for two minutes. */
  familyAccessCode: (id: string, screenId: string) => request<FamilyAccessCodeResponse>('POST', `/api/admin/family-access/${encodeURIComponent(id)}/code`, { screenId }),
  familyAccessRevokeDevice: (id: string, deviceId: string) =>
    request<{ ok: true }>('DELETE', `/api/admin/family-access/${encodeURIComponent(id)}/devices/${encodeURIComponent(deviceId)}`),
  familyAccessDelete: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/family-access/${encodeURIComponent(id)}`),

  // ---- Events from a photo, a PDF or a text (features.eventImport, server/routes/eventImport.js). The key is write-only and
  // tied to the address it is saved for ----
  eventImport: () => request<EventImportState>('GET', '/api/admin/event-import'),
  setAiKey: (key: string, ai: AiConfig) => request<AiKeyStatus>('PUT', '/api/admin/event-import/key', { key, ...ai }),
  testAi: (body: AiConfig & { key?: string }) => request<AiTestResult>('POST', '/api/admin/event-import/test', body),
  readDocument: (body: EventImportRequest, signal?: AbortSignal) => request<EventImportResult>('POST', '/api/admin/event-import/read', body, { signal }),
  saveImport: (body: { calendar: string; memberId: string | null; events: EventDraft[] }) => request<EventImportSaved>('POST', '/api/admin/event-import/save', body),

  eventsPreview: (body: EventsPreviewRequest) => request<EventsPreviewResponse>('POST', '/api/admin/events/preview', body),
  parseBirthdaysCsv: (text: string) => request<BirthdayCsvResult>('POST', '/api/admin/birthdays/parse-csv', { text }),
  countdowns: (screen: string) => request<CountdownsResponse>('GET', `/api/admin/countdowns${q({ screen })}`),

  announce: (body: AnnounceRequest) => request<AnnounceResponse>('POST', '/api/admin/announce', body),
  announcements: () => request<AnnouncementsResponse>('GET', '/api/admin/announcements'),
  clearAnnouncement: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/announcements/${encodeURIComponent(id)}`),
  clearAnnouncements: () => request<{ ok: true; cleared: number }>('DELETE', '/api/admin/announcements'),

  tokens: () => request<ApiTokenInfo[]>('GET', '/api/admin/tokens'),
  createToken: (name: string, scopes?: TokenScope[]) => request<ApiTokenCreated>('POST', '/api/admin/tokens', scopes ? { name, scopes } : { name }),
  setTokenScopes: (id: string, scopes: TokenScope[]) => request<ApiTokenInfo>('PATCH', `/api/admin/tokens/${encodeURIComponent(id)}`, { scopes }),
  /** values pushed by POST /api/hooks/values (the builder's key picker, the API page) */
  hookValues: () => request<{ values: HookValueInfo[] }>('GET', '/api/admin/values'),
  // data cards (market, sports, stocks, currency): pickers, the builder's preview and the Finnhub key (server/routes/data.js)
  dataCoins: (q: string) => request<CoinSearchResult>('GET', `/api/admin/data/coins?q=${encodeURIComponent(q)}`),
  dataLeagues: () => request<SportsLeaguesResult>('GET', '/api/admin/data/sports/leagues'),
  dataTeams: (league: string, q = '') => request<SportsTeamsResult>('GET', `/api/admin/data/sports/teams?league=${encodeURIComponent(league)}&q=${encodeURIComponent(q)}`),
  dataCurrencies: () => request<CurrencyListResult>('GET', '/api/admin/data/currency/currencies'),
  dataSymbols: (q: string) => request<SymbolSearchResult>('GET', `/api/admin/data/stocks/symbols?q=${encodeURIComponent(q)}`),
  dataPreview: (body: DataPreviewRequest) => request<DataPreviewResponse>('POST', '/api/admin/data/preview', body),
  /** Screen designs of marcohome.app: the server asks for them, only when the owner opens that part of the picker. */
  communityDesigns: () => request<CommunityDesignsResponse>('GET', '/api/admin/designs'),
  communityDesign: (slug: string) => request<CommunityDesignResponse>('GET', `/api/admin/designs/${encodeURIComponent(slug)}`),
  stocksKey: () => request<StocksKeyStatus>('GET', '/api/admin/data/stocks/key'),
  putStocksKey: (key: string) => request<StocksKeyStatus>('PUT', '/api/admin/data/stocks/key', { key }),
  deleteHookValue: (key: string) => request<{ ok: true }>('DELETE', `/api/admin/values/${encodeURIComponent(key)}`),
  revokeToken: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/tokens/${encodeURIComponent(id)}`),

  backups: () => request<BackupInfo[]>('GET', '/api/admin/backups'),
  createBackup: () => request<BackupInfo>('POST', '/api/admin/backups', {}),
  backupUrl: (id: string) => `/api/admin/backups/${encodeURIComponent(id)}`,
  /** A backup file's content (a 401 here, as for every call, sends the admin through sign in again first). */
  backupFile: (id: string) => request<unknown>('GET', `/api/admin/backups/${encodeURIComponent(id)}`),
  /** `keepLists`: the household's own lists stay as they are now (going back in the change history). */
  restoreBackup: (id: string, keepLists = false) =>
    request<{ ok: true; config: StoredConfig; repaired?: string[] }>('POST', `/api/admin/backups/${encodeURIComponent(id)}/restore`, keepLists ? { lists: 'keep' } : {}),
  /** What restoring that backup would change. */
  backupPreview: (id: string, keepLists = false) => request<RestorePreview>('GET', `/api/admin/backups/${encodeURIComponent(id)}/preview?lists=${keepLists ? 'keep' : 'all'}`),
  history: () => request<HistoryResponse>('GET', '/api/admin/history'),
  historyChanges: (id: string) => request<HistoryChanges>('GET', `/api/admin/history/${encodeURIComponent(id)}`),
  deleteBackup: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/backups/${encodeURIComponent(id)}`),
  exportConfig: (includeSecrets: boolean, password?: string) => request<ExportBundle>('POST', '/api/admin/export', { includeSecrets, ...(password ? { password } : {}) }),
  importPreview: (bundle: unknown) => request<ImportPreview>('POST', '/api/admin/import/preview', { bundle, lang: getLang() }),
  importApply: (body: ImportApplyRequest) => request<{ ok: true; config: StoredConfig; loggedOut?: boolean }>('POST', '/api/admin/import/apply', body),

  activity: (params: { type?: string; level?: string; q?: string; actor?: string; before?: string; limit?: number }) =>
    request<ActivityResponse>('GET', `/api/admin/activity${q(params)}`),
  clearActivity: () => request<{ ok: true }>('DELETE', '/api/admin/activity'),
};

/** Trigger a browser download of a JSON value (export uses POST, so no plain link). */
export function downloadJson(value: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function xhrUpload<T>(method: string, url: string, fd: FormData, onProgress?: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-Requested-With', 'fetch');
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve(data as T);
      } else {
        if (xhr.status === 401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
        reject(new ApiError(xhr.status, apiErrorMessage(xhr.status, data), data));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'network'));
    xhr.send(fd);
  });
}

export interface PhotoUpload {
  blob: Blob;
  name: string;
  thumb?: Blob;
  focusX?: number;
  focusY?: number;
  /** day taken (YYYY-MM-DD) from the original file, as an optimized copy has no EXIF */
  takenAt?: string;
}

/**
 * Multipart upload (XHR for progress). Field `photos[]` as documented in docs/API.md, optional `thumbs[]` (same order) and `meta`
 * (focal points, day taken). `onConflict` decides what happens when the name is taken (server default: rename).
 */
export function uploadPhotos(
  files: PhotoUpload[],
  onConflict: PhotoConflictPolicy = 'rename',
  onProgress?: (fraction: number) => void
): Promise<PhotoUploadResult> {
  const fd = new FormData();
  fd.append(
    'meta',
    JSON.stringify(
      files.map((f) => {
        const m = { ...(f.focusX !== undefined && f.focusY !== undefined ? { focusX: f.focusX, focusY: f.focusY } : {}), ...(f.takenAt ? { takenAt: f.takenAt } : {}) };
        return Object.keys(m).length ? m : null;
      })
    )
  );
  for (const f of files) {
    fd.append('photos[]', f.blob, f.name);
    if (f.thumb) fd.append('thumbs[]', f.thumb, 'thumb.jpg');
  }
  return xhrUpload('POST', `/api/admin/photos?onConflict=${onConflict}`, fd, onProgress);
}

/**
 * Test ring with a picture, for servers that show uploaded snapshots (features.doorbellLive off): the same multipart
 * form a Home Assistant automation sends to POST /api/hooks/doorbell (`image` plus the request fields).
 */
export function doorbellWithImage(body: DoorbellRequest, image: Blob): Promise<DoorbellResponse> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(body)) if (v !== undefined) fd.append(k, Array.isArray(v) ? v.join(',') : String(v));
  fd.append('image', image, 'doorbell.jpg');
  return xhrUpload('POST', '/api/admin/doorbell', fd);
}

/** One video (field "video", at most 2 GiB). `onConflict` decides what happens when the name is taken (server default: rename). */
export function uploadVideo(file: File, onConflict: PhotoConflictPolicy = 'rename', onProgress?: (fraction: number) => void): Promise<VideoUploadResult> {
  const fd = new FormData();
  fd.append('video', file, file.name);
  return xhrUpload('POST', `/api/admin/videos?onConflict=${onConflict}`, fd, onProgress);
}

/** The poster frame of a video (JPEG or WebP, at most 2 MB) and what the browser read of it. */
export function uploadVideoPoster(name: string, poster: Blob | null, meta: { duration?: number; width?: number; height?: number }): Promise<AdminVideo> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(meta)) if (typeof v === 'number' && Number.isFinite(v)) fd.append(k, String(v));
  if (poster) fd.append('poster', poster, poster.type === 'image/webp' ? 'poster.webp' : 'poster.jpg');
  return xhrUpload('POST', `/api/admin/videos/${encodeURIComponent(name)}/poster`, fd);
}

/** Thumbnail for a photo already in the gallery. */
export function uploadThumb(file: string, thumb: Blob): Promise<AdminPhoto> {
  const fd = new FormData();
  fd.append('thumb', thumb, 'thumb.jpg');
  return xhrUpload('PUT', `/api/admin/photos/${encodeURIComponent(file)}/thumb`, fd);
}
