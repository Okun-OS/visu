'use client';
/** Häufig gebrauchte Daten der Community-Ansichten. */
import { useApi, useAsync } from '@/online/hooks';
import { loadBlocks } from '@/online/actions';
import { getApi, useOnline } from '@/online/session';
import { toast } from '@/components/ui/toast';
import type { UserSummary } from '@/domain/online/contract';
import { errorText, type CommunityText } from './common';

/** Eigene Modellkarten (für Anhänge und „Meine Modellkarten“). */
export function useMyCards() {
  const api = useApi();
  const pseudonym = useOnline((s) => s.me?.user.pseudonym);
  return useAsync(api && pseudonym ? () => api.cards({ owner: pseudonym }) : null, [api, pseudonym]);
}

export function useCategories() {
  const api = useApi();
  return useAsync(api ? () => api.categories() : null, [api]);
}

/** Übersetzter Kategoriename; unbekannte Kennungen erscheinen unverändert. */
export function categoryName(tc: CommunityText, slug: string): string {
  return tc.forum.category[slug] ?? slug;
}

/** Blockieren bzw. Blockierung aufheben (mit Rückmeldung). */
export async function toggleBlock(tc: CommunityText, user: UserSummary, block: boolean): Promise<boolean> {
  const api = getApi();
  if (!api) return false;
  try {
    if (block) await api.block(user.id);
    else await api.unblock(user.id);
    await loadBlocks();
    toast.success(block ? tc.user.blocked(user.pseudonym) : tc.user.unblocked(user.pseudonym));
    return true;
  } catch (e) {
    toast.error(errorText(tc, e));
    return false;
  }
}
