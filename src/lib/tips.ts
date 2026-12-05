/**
 * Which tip tours (components/tour.tsx) the user has seen. Each shows once, the first time its screen opens.
 * Settings → Show tips again clears them.
 */
import Storage from 'expo-sqlite/kv-store';

export type TipSet = 'home' | 'receipt';
const SETS: TipSet[] = ['home', 'receipt'];
const key = (set: TipSet) => `tips.${set}`;

export const tipsSeen = (set: TipSet) => Storage.getItemSync(key(set)) === '1';
export const setTipsSeen = (set: TipSet) => Storage.setItemSync(key(set), '1');
export const resetTips = () => SETS.forEach((set) => Storage.removeItemSync(key(set)));
