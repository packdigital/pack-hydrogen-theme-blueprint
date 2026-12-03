import type {AppLoadContext} from 'react-router';
import {CacheCustom} from '@shopify/hydrogen';
import type {Pack} from '@pack/hydrogen';

import {PRODUCT_GROUPINGS_BY_HANDLES_QUERY} from '~/data/graphql/pack/settings';
import type {Group, Page} from '~/lib/types';
import {getErrorMessage, reportError} from '~/lib/utils/error.utils';

type QueryReturn = Awaited<ReturnType<Pack['query']>>;
type PackTestInfo = QueryReturn['packTestInfo'];

type GetPageReturn<K extends string> = Record<K, Page | undefined> & {
  packTestInfo?: PackTestInfo;
};

/*
 * Fetches page data from Pack with all sections,
 * using recursive calls in case there are more than 25 sections
 */
export const getPage = async <K extends string = 'page'>({
  context,
  handle,
  pageKey = 'page' as K,
  query,
}: {
  context: AppLoadContext;
  handle: string;
  pageKey?: K;
  query: string;
}) => {
  const {pack, storefront} = context;
  let packTestInfo: PackTestInfo;
  try {
    const getPageWithAllSections = async ({
      accumulatedPage,
      cursor,
    }: {
      accumulatedPage: Page | null;
      cursor: string | null;
    }): Promise<Page | undefined> => {
      const {
        data,
        error,
        packTestInfo: queriedPackTestInfo,
      } = await pack.query(query, {
        variables: {
          handle,
          cursor,
          country: storefront.i18n.country,
          language: storefront.i18n.language,
        },
        cache: storefront.CacheLong(),
      });

      // Pack reports a missing page as a `resource_missing` error; any other
      // error is a failed request and must not be mistaken for a 404
      if (error && error.code !== 'resource_missing') throw error;
      if (!data?.[pageKey]) return undefined;

      if (!packTestInfo && queriedPackTestInfo) {
        packTestInfo = queriedPackTestInfo;
      }

      const {nodes = [], pageInfo} = {...data[pageKey].sections};
      const combinedSections = {
        nodes: [...(accumulatedPage?.sections?.nodes || []), ...nodes],
        pageInfo,
      };
      const combinedPage = {
        ...data[pageKey],
        sections: combinedSections,
      };
      if (pageInfo?.hasNextPage) {
        return getPageWithAllSections({
          accumulatedPage: combinedPage,
          cursor: pageInfo.endCursor,
        });
      }
      return combinedPage;
    };
    const page = await getPageWithAllSections({
      accumulatedPage: null,
      cursor: null,
    });
    return {[pageKey]: page, packTestInfo} as GetPageReturn<K>;
  } catch (error) {
    reportError(error, {source: 'getPage', handle});
    // 503 tells crawlers and caches the failure is temporary
    throw new Response(null, {status: 503});
  }
};

/*
 * Pack purges its edge copy of a grouping within a minute of a group or product
 * change, so the entry is fresh for 30 seconds. A day of stale-while-revalidate
 * keeps serving the last good grouping while Pack is unreachable
 */
const PRODUCT_GROUPING_CACHE = CacheCustom({
  maxAge: 30,
  staleWhileRevalidate: 86400,
});

/*
 * The Pack product grouping holding each handle, keyed by handle; null where a
 * product has none. Throws when Pack answers with an error, so callers decide
 * how to degrade instead of treating an outage as "no grouping"
 */
export const getProductGroupingsByHandles = async (
  context: AppLoadContext,
  handles: string[],
): Promise<Record<string, Group | null>> => {
  if (!handles.length) return {};
  const {data, error} = await context.pack.query(
    PRODUCT_GROUPINGS_BY_HANDLES_QUERY,
    {variables: {handles}, cache: PRODUCT_GROUPING_CACHE},
  );
  const groupings = data?.groupsByProductHandles;
  if (error || !Array.isArray(groupings)) {
    throw new Error(
      `Pack groupsByProductHandles failed: ${getErrorMessage(error ?? data)}`,
    );
  }
  // Pack answers in request order, with null for a product without a grouping
  return Object.fromEntries(
    handles.map((handle, index) => [handle, groupings[index] ?? null]),
  );
};
