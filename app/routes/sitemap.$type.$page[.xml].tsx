import {getSitemap} from '@shopify/hydrogen';
import {XMLParser, XMLBuilder} from 'fast-xml-parser';
import type {AppLoadContext} from 'react-router';

import {getSiteSettings} from '~/lib/server-utils/settings.server';
import {CMS_ARTICLES_QUERY} from '~/data/graphql/pack/article-page';
import {CMS_BLOGS_QUERY} from '~/data/graphql/pack/blog-page';
import {CMS_COLLECTION_PAGES_BY_HANDLES_QUERY} from '~/data/graphql/pack/collection-page';
import {CMS_PAGES_QUERY} from '~/data/graphql/pack/page';
import {CMS_PRODUCT_PAGES_BY_HANDLES_QUERY} from '~/data/graphql/pack/product-page';

import {PACK_NATIVE_TEMPLATE_TYPES} from './[sitemap.xml]';
import type {Route} from './+types/sitemap.$type.$page[.xml]';

const STATIC_PAGES = (accountNoIndex: boolean) =>
  [
    {handle: 'account', seo: {noIndex: accountNoIndex}, isStatic: true},
    {handle: 'account/login', seo: {noIndex: accountNoIndex}, isStatic: true},
    {
      handle: 'account/register',
      seo: {noIndex: accountNoIndex},
      isStatic: true,
    },
    {handle: 'cart', seo: {noIndex: false}, isStatic: true},
    {handle: 'search', seo: {noIndex: false}, isStatic: true},
  ] as {handle: string; seo: {noIndex: boolean}; isStatic: boolean}[];

const EDGES: Record<string, string> = {
  products: 'productPages',
  collections: 'collectionPages',
  pages: 'pages',
  blogs: 'blogs',
  articles: 'articles',
};

const PACK_QUERIES: Record<string, string> = {
  products: CMS_PRODUCT_PAGES_BY_HANDLES_QUERY,
  collections: CMS_COLLECTION_PAGES_BY_HANDLES_QUERY,
  pages: CMS_PAGES_QUERY,
  blogs: CMS_BLOGS_QUERY,
  articles: CMS_ARTICLES_QUERY,
};

// Pack accepts up to 250 published handles per lookup (a Shopify sitemap page),
// and 25 for preview reads.
const MAX_HANDLES_PER_QUERY = 250;
const MAX_PREVIEW_HANDLES_PER_QUERY = 25;

/*
 * Looks up the Pack page for each handle, in order, with null where there is
 * none. Throws a 503 rather than building a sitemap from a failed lookup.
 */
const getPagesByHandles = async ({
  type,
  handles,
  context,
}: {
  type: string;
  handles: string[];
  context: AppLoadContext;
}) => {
  const chunkSize = context.pack.isPreviewModeEnabled()
    ? MAX_PREVIEW_HANDLES_PER_QUERY
    : MAX_HANDLES_PER_QUERY;
  const pages: any[] = [];
  for (let i = 0; i < handles.length; i += chunkSize) {
    const chunk = handles.slice(i, i + chunkSize);
    const {data, error} = await context.pack.query(PACK_QUERIES[type], {
      variables: {handles: chunk},
      cache: context.storefront.CacheLong(),
    });
    // Results line up with the requested handles by index.
    if (error || data?.[EDGES[type]]?.length !== chunk.length) {
      console.error(`Sitemap ${type} lookup failed`, error);
      throw new Response(null, {
        status: 503,
        headers: {'Cache-Control': 'no-store'},
      });
    }
    pages.push(...data[EDGES[type]]);
  }
  return pages;
};

const getPagesFromType = async ({
  type,
  context,
}: {
  type: string;
  context: AppLoadContext;
}) => {
  const query = PACK_QUERIES[type];

  const getPages: any = async ({
    first,
    pages,
    cursor,
  }: {
    first: number;
    pages: any[] | null;
    cursor: string | null;
  }) => {
    const {data} = await context.pack.query(query, {
      variables: {first, cursor},
      cache: context.storefront.CacheLong(),
    });
    const {endCursor, hasNextPage} = data[EDGES[type]].pageInfo;
    const compiledPages = [...(pages || []), ...data[EDGES[type]].nodes];
    if (hasNextPage && compiledPages.length < 10000) {
      return getPages({
        first: Math.min(10000 - compiledPages.length, 100),
        pages: compiledPages,
        cursor: endCursor,
      });
    }
    return compiledPages;
  };

  return await getPages({
    first: 25,
    pages: null,
    cursor: null,
  });
};

export async function loader({request, params, context}: Route.LoaderArgs) {
  const {type = '', page} = params;
  const {storefront} = context;

  const packQuery = PACK_QUERIES[type];
  const isPackNativeTemplateType = PACK_NATIVE_TEMPLATE_TYPES.includes(type);

  // If not valid sitemap type, return 404
  if (!packQuery) throw new Response(null, {status: 404});
  // If Pack native template type and not page 1, return 404
  if (isPackNativeTemplateType && page !== '1')
    throw new Response(null, {status: 404});

  const baseUrl = new URL(request.url).origin;

  /* ------------------------------------------------------------------------- */
  /* If Pack native template type, build sitemap from Pack query for that type */
  /* ------------------------------------------------------------------------- */
  if (isPackNativeTemplateType) {
    let pages = await getPagesFromType({type, context});

    // Add static pages to the pages sitemap
    if (type === 'pages') {
      const siteSettings = await getSiteSettings(context);
      const accountNoIndex =
        !!siteSettings?.data?.siteSettings?.settings?.account?.noIndex;
      pages = [...pages, ...STATIC_PAGES(accountNoIndex)];
    }

    const xmlToBuild = {
      urlset: {
        '@_xmlns': 'http://www.sitemaps.org/schemas/sitemap/0.9',
        '@_xmlns:xhtml': 'http://www.w3.org/1999/xhtml',
        url: pages.reduce(
          (acc: {loc: string; changefreq: string}[], page: any) => {
            if (page.seo?.noIndex) return acc;
            let pathname = `/${type}/${page.handle}`;
            if (page.isStatic) pathname = `/${page.handle}`;
            if (page.handle === '/') pathname = '/';
            /*
             * If article url's do not follow the pattern
             * `/blogs/$blogHandle/$handle`, and instead use
             * `/articles/$handle`, delete this conditional
             */
            if (type === 'articles') {
              const blogHandle = page.blog?.handle;
              if (blogHandle) {
                pathname = `/blogs/${blogHandle}/${page.handle}`;
              }
            }
            return [
              ...acc,
              {
                loc: `${baseUrl}${pathname}`,
                changefreq: 'daily',
              },
            ];
          },
          [],
        ),
      },
    };
    const xmlBuilder = new XMLBuilder({ignoreAttributes: false});
    const sitemapXml = xmlBuilder.build(xmlToBuild);

    return new Response(sitemapXml, {
      headers: {
        'Content-Type': 'application/xml',
        'xml-version': '1.0',
        encoding: 'UTF-8',
        'Cache-Control': `max-age=${60 * 60 * 24}`,
      },
    });
  }

  /* ------------------------------------------------------------ */
  /* If Shopify template type, build initial sitemap from Shopify */
  /* ------------------------------------------------------------ */
  const response = await getSitemap({
    storefront,
    request,
    params,
    // The locales to include in the sitemap
    locales: ['EN-US'],
    // A function to generate a link for a given resource
    getLink: ({type, baseUrl, handle, locale}) => {
      if (!locale) return `${baseUrl}/${type}/${handle}`;
      return `${baseUrl}/${locale}/${type}/${handle}`;
    },
  });

  const shopifySitemapXml = await response.clone().text();
  const xmlParser = new XMLParser({ignoreAttributes: false});
  const xml = xmlParser.parse(shopifySitemapXml);

  const urls = (
    Array.isArray(xml.urlset?.url) ? xml.urlset.url : [xml.urlset?.url]
  ).filter(Boolean);
  const pages = await getPagesByHandles({
    type,
    handles: urls.map((url: any) => url.loc.split('/').pop()),
    context,
  });

  // Filter out pages that should not be indexed via Pack customizer page settings
  const filteredSitemap = urls
    .filter((_url: any, index: number) => {
      const page = pages[index];
      return (
        !page?.seo?.noIndex &&
        (type !== 'products' ||
          // If product, ensure product is active
          page?.sourceProduct?.data?.status === 'ACTIVE')
      );
    })
    .map((url: any) => ({loc: url.loc, changefreq: 'weekly'}));

  const xmlToBuild = {
    urlset: {
      '@_xmlns': 'http://www.sitemaps.org/schemas/sitemap/0.9',
      '@_xmlns:xhtml': 'http://www.w3.org/1999/xhtml',
      url: filteredSitemap,
    },
  };

  const xmlBuilder = new XMLBuilder({ignoreAttributes: false});
  const sitemapXml = xmlBuilder.build(xmlToBuild);

  return new Response(sitemapXml, {
    headers: {
      'Content-Type': 'application/xml',
      'xml-version': '1.0',
      encoding: 'UTF-8',
      'Cache-Control': `max-age=${60 * 60 * 24}`,
    },
  });
}
