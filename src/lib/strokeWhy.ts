import type { TextKey } from '../i18n';
import type { MissReason } from './strokeMisses';

/** Why a stroke was refused -> its text (the matcher's reasons, plus `order`: a good stroke that comes later). */
export const WHY: Record<MissReason, TextKey> = {
  direction: 'practice.direction',
  shape: 'practice.shape',
  position: 'practice.position',
  short: 'practice.short',
  long: 'practice.long',
  order: 'practice.order'
};

/** The same, said afterwards about a stroke often missed ("not this stroke yet" only makes sense while writing). */
export const MISS_WHY: Record<MissReason, TextKey> = { ...WHY, order: 'practice.wrongOrder' };
