import {CACHE_NONE, CACHE_SHORT} from '~/data/cache';
import {MAX_GROUPING_HANDLES} from '~/lib/constants';
import {getProductGroupingsByHandles} from '~/lib/server-utils/pack.server';
import {reportError} from '~/lib/utils/error.utils';

import type {Route} from './+types/($locale).api.product-groupings';

// Shopify caps product handles at 255 characters
const MAX_HANDLE_LENGTH = 255;

/*
 * The Pack grouping for each product handle in `handles` (comma separated),
 * keyed by handle; null where a product has none. Product items ask for the
 * handles they render instead of loading every grouping up front. Handles are
 * sorted so visitors who render the same items share a cache entry
 */
export async function loader({request, context}: Route.LoaderArgs) {
  const handles = [
    ...new Set(
      (new URL(request.url).searchParams.get('handles') ?? '')
        .split(',')
        .filter(Boolean),
    ),
  ].sort();

  if (
    !handles.length ||
    handles.length > MAX_GROUPING_HANDLES ||
    handles.some((handle) => handle.length > MAX_HANDLE_LENGTH)
  ) {
    return Response.json(
      {
        groupings: null,
        errors: [
          `Pass 1 to ${MAX_GROUPING_HANDLES} handles of at most ${MAX_HANDLE_LENGTH} characters`,
        ],
      },
      {status: 400},
    );
  }

  try {
    const groupings = await getProductGroupingsByHandles(context, handles);
    return Response.json(
      {groupings},
      {
        headers: {
          // Preview mode can serve draft content, so it must not be cached
          'cache-control': context.pack.isPreviewModeEnabled()
            ? CACHE_NONE
            : CACHE_SHORT,
        },
      },
    );
  } catch (error) {
    reportError(error, {source: 'api.product-groupings', handles});
    // Not "no grouping": the client asks again later
    return Response.json(
      {groupings: null, errors: ['Product groupings are unavailable']},
      {status: 502},
    );
  }
}
