import {useMemo} from 'react';
import {useLoaderData} from 'react-router';
import {ProductProvider} from '@shopify/hydrogen-react';
import {
  Analytics,
  AnalyticsPageType,
  getSeoMeta,
  storefrontRedirect,
} from '@shopify/hydrogen';
import {RenderSections} from '@pack/react';
import type {ShopifyAnalyticsProduct} from '@shopify/hydrogen';

import {normalizeAdminProduct} from '~/lib/utils';
import {reportError} from '~/lib/utils/error.utils';
import {
  getPage,
  getProductGroupingsByHandles,
} from '~/lib/server-utils/pack.server';
import {getShop, getSiteSettings} from '~/lib/server-utils/settings.server';
import {
  getGroupingProducts,
  getProductWithInitialGrouping,
  getSelectedProductOptions,
} from '~/lib/server-utils/product.server';
import {seoPayload} from '~/lib/server-utils/seo.server';
import {checkForTrailingEncodedSpaces} from '~/lib/server-utils/app.server';
import {PRODUCT_PAGE_QUERY} from '~/data/graphql/pack/product-page';
import {ADMIN_PRODUCT_QUERY} from '~/data/graphql/admin/product';
import {PRODUCT_QUERY} from '~/data/graphql/storefront/product';
import {Product} from '~/components/Product';
import {routeHeaders} from '~/data/cache';
import {useGlobal, useProductWithGrouping} from '~/hooks';
import type {
  Page,
  ProductWithInitialGrouping,
  SelectedVariant,
} from '~/lib/types';

import type {Route} from './+types/($locale).products.$handle';

export const headers = routeHeaders;

/*
 * To add metafields to product object, update the PRODUCT_METAFIELDS_IDENTIFIERS
 * constant under lib/constants/product.ts
 */

export async function loader({params, context, request}: Route.LoaderArgs) {
  const {handle} = params;
  const {admin, pack, storefront} = context;

  if (!handle) throw new Response(null, {status: 404});

  // Check for trailing encoded spaces and redirect if needed
  const urlRedirect = checkForTrailingEncodedSpaces(request);
  if (urlRedirect) return urlRedirect;

  const storeDomain = storefront.getShopifyDomain();
  const isPreviewModeEnabled = pack.isPreviewModeEnabled();

  // Kick off fetches that don't depend on selectedOptions immediately so they
  // run concurrently with getSelectedProductOptions (which can itself query
  // the Storefront API) rather than waiting behind it. Only PRODUCT_QUERY
  // needs the resolved options.
  // The product itself comes from Shopify, so a Pack outage only drops the CMS
  // sections instead of failing the whole page
  const productPagePromise = getPage({
    context,
    handle,
    pageKey: 'productPage',
    query: PRODUCT_PAGE_QUERY,
  }).catch(() => ({productPage: undefined}));
  // The grouping and its products depend only on the handle. A failed lookup
  // renders the PDP without the other colors rather than failing it
  const groupingPromise = getProductGroupingsByHandles(context, [handle])
    .then((groupings) => groupings[handle])
    .catch((error) => {
      reportError(error, {source: 'getProductGroupingsByHandles', handle});
      return null;
    });
  const groupingProductsPromise = groupingPromise.then((grouping) =>
    grouping ? getGroupingProducts({context, grouping}) : undefined,
  );
  const shopPromise = getShop(context);
  const siteSettingsPromise = getSiteSettings(context);

  const selectedOptions = await getSelectedProductOptions({
    handle,
    context,
    request,
  });

  const [{productPage}, {product: storefrontProduct}, shop, siteSettings] =
    await Promise.all([
      productPagePromise,
      storefront.query(PRODUCT_QUERY, {
        variables: {
          handle,
          selectedOptions,
          country: storefront.i18n.country,
          language: storefront.i18n.language,
        },
        cache: storefront.CacheShort(),
      }),
      shopPromise,
      siteSettingsPromise,
    ]);

  let queriedProduct = storefrontProduct;
  let productStatus = 'ACTIVE';

  if (admin && isPreviewModeEnabled) {
    if (!queriedProduct) {
      const {productByIdentifier: adminProduct} = await admin.query(
        ADMIN_PRODUCT_QUERY,
        {variables: {handle}, cache: admin.CacheShort()},
      );
      if (adminProduct) {
        queriedProduct = normalizeAdminProduct(adminProduct);
        productStatus = adminProduct.status;
      }
    }
  }

  if (!queriedProduct) {
    const redirect = await storefrontRedirect({request, storefront});
    if (redirect.status === 301) return redirect;
    throw new Response(null, {status: 404});
  }

  const [grouping, groupingProducts] = await Promise.all([
    groupingPromise,
    groupingProductsPromise,
  ]);
  const product = getProductWithInitialGrouping({
    product: queriedProduct,
    grouping,
    groupingProducts,
  });

  const selectedVariant = product.selectedVariant ?? product.variants?.nodes[0];

  const productAnalytics: ShopifyAnalyticsProduct = {
    productGid: product.id,
    variantGid: selectedVariant?.id || '',
    name: product.title,
    variantName: selectedVariant?.title || '',
    brand: product.vendor,
    price: selectedVariant?.price?.amount || '',
  };
  const analytics = {
    pageType: AnalyticsPageType.product,
    resourceId: product.id,
    products: [productAnalytics],
    totalValue: Number(selectedVariant?.price?.amount || 0),
  };
  const seo = seoPayload.product({
    product,
    selectedVariant,
    page: productPage,
    shop,
    siteSettings,
    url: request.url,
  });

  return {
    analytics,
    product,
    productPage,
    productStatus,
    selectedVariant,
    seo,
    storeDomain,
    url: request.url,
  };
}

export const meta: Route.MetaFunction = ({matches}) => {
  return (
    getSeoMeta(...matches.map((match) => (match?.loaderData as any)?.seo)) || []
  );
};

export default function ProductRoute() {
  const {
    product: initialProduct,
    productPage,
    selectedVariant: initialSelectedVariant,
  } = useLoaderData<{
    product: ProductWithInitialGrouping;
    productPage?: Page;
    selectedVariant?: SelectedVariant;
  }>();
  const {isCartReady} = useGlobal();
  const product = useProductWithGrouping(initialProduct);

  /*
   * Option changes update the URL with history.replaceState (see Product.tsx),
   * which React Router doesn't track. A loader revalidation (fetcher submit,
   * useRevalidator, Pack test exposure) therefore returns the variant for the
   * URL the page loaded with, and ProductProvider resets to it, undoing the
   * shopper's choice. Seed from the current URL so a revalidation keeps it.
   * On the server and first client render this matches the loader's variant
   */
  const initialVariantId = useMemo(() => {
    if (typeof window === 'undefined') return initialSelectedVariant?.id;
    const params = new URLSearchParams(window.location.search);
    const urlVariant = product.variants?.nodes.find((variant) =>
      variant.selectedOptions.every(
        ({name, value}) => params.get(name) === value,
      ),
    );
    return urlVariant?.id || initialSelectedVariant?.id;
  }, [product, initialSelectedVariant?.id]);

  return (
    <ProductProvider data={product} initialVariantId={initialVariantId || null}>
      <div data-comp="ProductRoute">
        <Product
          product={product}
          initialSelectedVariant={initialSelectedVariant}
        />

        {productPage && <RenderSections content={productPage} />}
      </div>

      {isCartReady && (
        <Analytics.ProductView
          data={{
            products: [
              {
                id: product.id,
                title: product.title,
                price: initialSelectedVariant?.price.amount || '0',
                vendor: product.vendor,
                variantId: initialSelectedVariant?.id || '',
                variantTitle: initialSelectedVariant?.title || '',
                quantity: 1,
              },
            ],
          }}
          customData={{product, selectedVariant: initialSelectedVariant}}
        />
      )}
    </ProductProvider>
  );
}
