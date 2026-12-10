import type { QueryClient } from '@tanstack/react-query';

/** Anything derived from campaign metrics must be refetched after metrics change. */
export function refreshCampaignData(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (q) => {
      const key = String(q.queryKey[0]);
      return key.startsWith('dash-') || key.startsWith('campaign');
    },
  });
}
