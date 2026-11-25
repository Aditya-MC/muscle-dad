import { getCopy, type Copy } from '@muscle-dad/shared';
import { usePrefs } from './prefs';

/** Copy in the user's chosen voice (Dad or plain). */
export function useCopy(): Copy {
  const { dadVoice } = usePrefs();
  return getCopy(dadVoice ? 'dad' : 'plain');
}

/** Functional screens (timezone, export, delete account, precise errors) are always plain. */
export const plainCopy: Copy = getCopy('plain');
