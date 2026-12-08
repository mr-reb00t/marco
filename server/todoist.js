// Todoist (#56): the household's Todoist account, linked with a personal API token. The token lives in secrets.json
// (`todoist: { token, id, name, email }`), travels only to api.todoist.com in the Authorization header, and never
// reaches the config, a display, a log or the admin (which sees whether one is set and whose it is). URLs and
// mapping in core/todoist.js; the cache, the refresh and the taps in microsoftTodo.js with the other lists.
import { request } from './lib/http.js';
import { getConfig, getSecrets, updateSecrets } from './store.js';
import {
  MAX_PROJECT_PAGES, MAX_TASK_PAGES, TODOIST_TOKEN_RE, projectItem, projectsUrl, taskDoneUrl, tasksUrl, todoistTaskItems,
  todoistTokenStatus, todoistUser, userUrl,
} from './core/todoist.js';

const TIMEOUT = 15_000;

/**
 * A failed call: `code` is auth_failed (401, token refused), rate_limited, not_found (404, or 403: no access to it) or
 * unavailable. Never Todoist's text.
 */
export class TodoistError extends Error {
  constructor(code, status = 0, retryAfterMs = 0) {
    super(`Todoist: ${code}`);
    this.code = code;
    this.status = status;
    if (retryAfterMs) this.retryAfterMs = retryAfterMs;
  }
}

const savedToken = () => {
  const t = getSecrets()?.todoist?.token;
  return typeof t === 'string' && TODOIST_TOKEN_RE.test(t) ? t : '';
};

/** A token is stored. */
export const hasTodoistToken = () => Boolean(savedToken());
/** Who the stored token belongs to (its Todoist user id): the cache keys and task ids change with the account. */
export const todoistAccountKey = () => (hasTodoistToken() ? String(getSecrets().todoist.id || 'todoist') : '');
/** GET /api/admin/todoist: { set, name, email }. */
export const todoistStatus = () => todoistTokenStatus(getSecrets()?.todoist);

async function call(url, { method = 'GET', token = savedToken() } = {}) {
  if (!token) throw new TodoistError('not_linked');
  let res;
  try {
    // no redirects: the token goes to api.todoist.com and nowhere else
    res = await request(url, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      timeout: TIMEOUT,
      throwOnError: false,
      redirect: 'error',
    });
  } catch (err) {
    throw new TodoistError('unavailable', err?.status || 0);
  }
  // 401: the token is refused. 403: a token that works but may not see this project or task (unshared from it)
  if (res.status === 401) throw new TodoistError('auth_failed', 401);
  if (res.status === 403) throw new TodoistError('not_found', 403);
  if (res.status === 429) {
    const secs = Number(res.headers?.['retry-after']);
    throw new TodoistError('rate_limited', 429, Number.isFinite(secs) && secs > 0 ? Math.min(secs, 3600) * 1000 : 0);
  }
  if (res.status === 404) throw new TodoistError('not_found', 404);
  if (!res.ok) throw new TodoistError('unavailable', res.status);
  if (res.status === 204 || !res.text) return {};
  try {
    return JSON.parse(res.text);
  } catch {
    throw new TodoistError('unavailable', res.status);
  }
}

/** Every page of a list endpoint (`{ results, next_cursor }`), up to `max` pages. */
async function pages(urlOf, max, token) {
  const out = [];
  let cursor = '';
  for (let i = 0; i < max; i++) {
    const j = await call(urlOf(cursor), { token });
    if (Array.isArray(j?.results)) out.push(...j.results);
    else if (Array.isArray(j)) out.push(...j);
    cursor = typeof j?.next_cursor === 'string' ? j.next_cursor : '';
    if (!cursor) break;
  }
  return out;
}

/** Tries a token: who it belongs to ({ id, name, email }). Throws TodoistError (auth_failed when refused). */
export async function checkTodoistToken(token) {
  let j;
  try {
    j = await call(userUrl(), { token });
  } catch (err) {
    // a token Todoist does not let read the account is no good either
    if (err.status === 403) throw new TodoistError('auth_failed', 403);
    throw err;
  }
  const u = todoistUser(j);
  if (!u) throw new TodoistError('unavailable');
  return u;
}

/** Stores a checked token with whose it is, or removes it (''). */
export function saveTodoistToken(token, user = null) {
  updateSecrets((s) => {
    if (token) s.todoist = { token, id: user?.id || '', name: user?.name || '', email: user?.email || '' };
    else delete s.todoist;
  });
}

/** The account's projects for the admin's picker. */
export async function listTodoistProjects() {
  return (await pages((c) => projectsUrl(c), MAX_PROJECT_PAGES)).map(projectItem).filter(Boolean);
}

/** The open tasks of one project, with their due day and time in the household's zone. */
export async function listTodoistTasks(projectId) {
  const tasks = await pages((c) => tasksUrl(projectId, c), MAX_TASK_PAGES);
  return todoistTaskItems(tasks, getConfig()?.datetime?.timezone);
}

/**
 * Closes (done) or reopens (not done) one task. A recurring task closed is not done at Todoist: it moves on to its
 * next date (microsoftTodo.js reads its list again rather than striking it through).
 */
export async function setTodoistTaskDone(taskId, done) {
  await call(taskDoneUrl(taskId, done), { method: 'POST' });
}
