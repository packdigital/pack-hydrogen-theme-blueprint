import invariant from 'tiny-invariant';
import type {AppLoadContext} from 'react-router';
import type {
  Product,
  ProductOptionValue,
} from '@shopify/hydrogen/storefront-api-types';

import {
  PRODUCT_OPTIONS_QUERY,
  PRODUCT_QUERY,
  PRODUCTS_QUERY,
} from '~/data/graphql/storefront/product';
import {
  ADMIN_PRODUCT_ITEM_BY_ID_QUERY,
  ADMIN_PRODUCT_QUERY,
} from '~/data/graphql/admin/product';
import {normalizeAdminProduct} from '~/lib/utils';
import {PRODUCT_SECTION_KEY} from '~/sections/Product';
import type {
  Group,
  Page,
  ProductsMap,
  ProductWithInitialGrouping,
} from '~/lib/types';

export const getSelectedProductOptions = async ({
  handle,
  context,
  request,
}: {
  handle?: string;
  context: AppLoadContext;
  request: Request;
}) => {
  try {
    const {storefront} = context;
    const searchParams = new URL(request.url).searchParams;
    const selectedOptions: Record<string, any>[] = [];

    if (searchParams.size) {
      // Query for product's options
      const {product: productWithOptions} = await storefront.query(
        PRODUCT_OPTIONS_QUERY,
        {
          variables: {
            handle,
            country: storefront.i18n.country,
            language: storefront.i18n.language,
          },
          cache: storefront.CacheLong(),
        },
      );
      if (productWithOptions) {
        const optionValuesByOptionName = Object.values({
          ...productWithOptions.options,
        } as Product['options']).reduce(
          (acc: Record<string, ProductOptionValue[]>, option) => {
            return {...acc, [option.name]: option.optionValues};
          },
          {},
        );
        // Set selected options from the query string
        searchParams.forEach((value, name) => {
          // Filter out non-option or invalid value search params
          const isValidOptionName = optionValuesByOptionName[name]?.some(
            (optionValue) => optionValue.name === value,
          );
          if (!isValidOptionName) return;
          selectedOptions.push({name, value});
        });
      }
    }

    return selectedOptions;
  } catch (error) {
    console.error('Error fetching selected product options:', error);
    return [];
  }
};

const FIRST = 250;

interface QueryProductsProps {
  context: AppLoadContext;
  query: string;
  variables?: Record<string, string | boolean | number | null>;
  count?: number;
}

export const queryProducts = async ({
  context,
  query,
  variables,
  count: passedCount = 10,
}: QueryProductsProps) => {
  try {
    if (!context || !query) return {products: [], hasMoreProducts: false};
    const {storefront} = context;

    let count = Number(passedCount);
    if (!count) count = 10;
    const isAll = count === Infinity; // only advisable for small inventory stores

    const initialFirst = isAll ? FIRST : count > FIRST ? FIRST : count;

    const getProducts = async ({
      products,
      cursor,
      first,
    }: {
      products: Product[] | null;
      cursor: string | null;
      first: number;
    }): Promise<{products: Product[]; hasMoreProducts: boolean}> => {
      const {products: queriedProducts} = await storefront.query(query, {
        variables: {
          ...variables,
          first,
          endCursor: cursor,
          country: storefront.i18n.country,
          language: storefront.i18n.language,
        },
        cache: storefront.CacheShort(),
      });
      const {endCursor, hasNextPage} = queriedProducts.pageInfo;
      const compiledProducts = [...(products || []), ...queriedProducts.nodes];
      if (hasNextPage && compiledProducts.length < count) {
        return getProducts({
          products: compiledProducts,
          cursor: endCursor,
          first: Math.min(first, count - compiledProducts.length),
        });
      }
      return {products: compiledProducts, hasMoreProducts: hasNextPage};
    };

    const {products, hasMoreProducts} = await getProducts({
      products: null,
      cursor: null,
      first: initialFirst,
    });

    invariant(products, 'No data returned from top search query');

    return {products, hasMoreProducts};
  } catch (error) {
    console.error('Error querying products:', error);
    return {products: [], hasMoreProducts: false};
  }
};

/*
 * Queries the products of a grouping, e.g. to build the PDP's color swatches
 */
export const getGroupingProducts = async ({
  context,
  grouping,
}: {
  context: AppLoadContext;
  grouping: Group;
}): Promise<Product[] | undefined> => {
  try {
    const {admin, pack} = context;
    const isPreviewModeEnabled = pack.isPreviewModeEnabled();

    const productsToQuery = [
      ...grouping.products,
      ...grouping.subgroups.flatMap(({products}) => products),
    ];

    const idsQuery = productsToQuery
      .map(({id}) => `id:${id?.split('/').pop()}`)
      .join(' OR ');

    const {products: queriedGroupingProducts} = await queryProducts({
      context,
      query: PRODUCTS_QUERY,
      variables: {query: idsQuery},
      count: productsToQuery.length,
    });

    let groupingProducts = queriedGroupingProducts;

    if (admin && isPreviewModeEnabled) {
      if (queriedGroupingProducts?.length !== productsToQuery.length) {
        const groupingProductsById = queriedGroupingProducts?.reduce(
          (acc: Record<string, Product>, product) => {
            return {...acc, [product.id]: product};
          },
          {},
        );

        const groupingProductsWithDrafts = await Promise.all(
          productsToQuery.map(async (groupProduct) => {
            if (groupingProductsById[groupProduct.id])
              return groupingProductsById[groupProduct.id];
            const {productByIdentifier: adminProduct} = await admin.query(
              ADMIN_PRODUCT_ITEM_BY_ID_QUERY,
              {variables: {id: groupProduct.id}, cache: admin.CacheShort()},
            );
            if (!adminProduct) return null;
            return normalizeAdminProduct(adminProduct);
          }),
        );
        groupingProducts = groupingProductsWithDrafts.filter(
          Boolean,
        ) as Product[];
      }
    }

    return groupingProducts;
  } catch (error) {
    console.error('Error fetching product grouping:', error);
    return undefined;
  }
};

export const getProductWithInitialGrouping = ({
  product,
  grouping,
  groupingProducts,
}: {
  product: Product;
  grouping?: Group | null;
  groupingProducts?: Product[];
}): ProductWithInitialGrouping => {
  return {
    ...product,
    ...(grouping
      ? {
          initialGrouping: {
            ...grouping,
            allProducts: [product, ...(groupingProducts || [])],
          },
        }
      : null),
  } as ProductWithInitialGrouping;
};

export const getProductsMapForPage = async ({
  context,
  page,
}: {
  context: AppLoadContext;
  page: Page;
}) => {
  try {
    const {admin, pack} = context;
    const isPreviewModeEnabled = pack.isPreviewModeEnabled();

    const productsMap: ProductsMap = {};
    const sectionsByKey = page.sections?.nodes?.reduce(
      (acc: Record<string, Record<string, any>[]>, section) => {
        return {
          ...acc,
          [section.data?._template]: [
            ...(acc[section.data?._template] || []),
            section,
          ],
        };
      },
      {},
    ) as Record<string, Record<string, any>[]>;
    const productSectionsProductIds =
      sectionsByKey?.[PRODUCT_SECTION_KEY]?.filter((section) => {
        return section.data?.sectionVisibility === 'visible';
      })?.map((section) => section.data?.product?.id) || [];
    const productIds = productSectionsProductIds;

    if (productIds?.length) {
      let {products} = await queryProducts({
        context,
        query: PRODUCTS_QUERY,
        variables: {
          query: productIds
            .filter(Boolean)
            .map((id) => {
              return `id:${typeof id === 'number' ? id : id.split('/').pop()}`;
            })
            .join(' OR '),
        },
        count: productIds.length,
      });

      if (admin && isPreviewModeEnabled) {
        if (products?.length !== productIds.length) {
          const productsById = products?.reduce(
            (acc, product) => {
              if (product.id) acc[product.id] = product;
              return acc;
            },
            {} as Record<string, Product>,
          );
          const productsWithDrafts = await Promise.all(
            productIds.map(async (id) => {
              if (!id) return null;
              if (productsById?.[id]) return productsById[id];
              const {productByIdentifier: adminProduct} = await admin.query(
                ADMIN_PRODUCT_ITEM_BY_ID_QUERY,
                {variables: {id}, cache: admin.CacheShort()},
              );
              if (!adminProduct) return null;
              return normalizeAdminProduct(adminProduct);
            }),
          );
          products = productsWithDrafts.filter(Boolean) as Product[];
        }
      }

      products.forEach((product) => {
        if (!product) return;
        productsMap[product.handle] = product;
      });
    }
    return productsMap;
  } catch (error) {
    console.error('Error fetching products for page:', error);
    return {};
  }
};
