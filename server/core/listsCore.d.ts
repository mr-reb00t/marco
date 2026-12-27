// Types for listsCore.js (the phone's and the admin's lists, the shopping card on a screen).
import type { AisleId, ListItem, ListKind, ListOp, ListOpResult, OwnList } from '../../web/shared/types';

export const AISLES: readonly AisleId[];
export const LOCAL_LIST: 'local';
export const LIST_KINDS: readonly ListKind[];
export const MAX_LISTS: number;
export const LIST_NAME_MAX: number;
export const ITEM_TEXT_MAX: number;
export const MAX_ITEMS_PER_LIST: number;
export const ITEM_UNITS: readonly string[];
export interface ListsData {
  items: { id: string; text: string; done: boolean; board?: string; qty?: number; unit?: string }[];
  boards: OwnList[];
  aisles?: Record<string, AisleId>;
  alias?: Record<string, string>;
}
export function itemKey(text: string): string;
export function parseItem(raw: string): { text: string; qty?: number; unit?: string };
export function qtyLabel(item: { qty?: number; unit?: string }, lang?: string): string;
export function splitItems(raw: string, shopping?: boolean): string[];
export function aisleOf(text: string, fixes?: Record<string, AisleId> | null, lang?: string): AisleId;
export function byAisle<T extends { done?: boolean; aisle?: AisleId }>(items: T[]): { aisle: AisleId; items: T[] }[];
export function applyListOp(s: ListsData, op: ListOp, o?: { newId?: () => string; now?: number }): ListOpResult;
export function listView(todo: ListsData, id: string, o?: { lang?: string }): ListItem[];
