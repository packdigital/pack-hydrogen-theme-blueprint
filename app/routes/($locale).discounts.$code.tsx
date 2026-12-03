import {redirect} from 'react-router';

import type {Route} from './+types/($locale).discounts.$code';

/**
 * Resolves the redirect value against the store's origin and returns a
 * same-origin path, or `/` for anything else, so a discount link can't send
 * shoppers to another site. Browsers read `/\evil.com` and `/<tab>/evil.com`
 * as `//evil.com`, so a check for `//` in the raw value isn't enough
 */
const getSameOriginPath = (
  value: string,
  origin: string,
  params: URLSearchParams,
) => {
  let target: URL;
  try {
    target = new URL(value, origin);
  } catch {
    target = new URL('/', origin);
  }
  if (target.origin !== origin) target = new URL('/', origin);
  params.forEach((paramValue, key) => {
    target.searchParams.append(key, paramValue);
  });
  // Collapse leading slashes so the path can't be read as `//host`
  const pathname = target.pathname.replace(/^\/+/, '/');
  return `${pathname}${target.search}${target.hash}`;
};

/**
 * Automatically applies a discount found on the url
 * If a cart exists it's updated with the discount, otherwise a cart is created with the discount already applied
 * @param ?redirect an optional path to return to otherwise return to the home page
 * @example
 * Example path applying a discount and redirecting
 * ```ts
 * /discounts/FREESHIPPING?redirect=/products
 *
 * ```
 * @preserve
 */
export async function loader({request, context, params}: Route.LoaderArgs) {
  const {cart} = context;
  // N.B. This route will probably be removed in the future.
  const session = context.session as any;
  const {code} = params;

  const url = new URL(request.url);
  const searchParams = new URLSearchParams(url.search);
  const redirectParam =
    searchParams.get('redirect') || searchParams.get('return_to') || '/';

  searchParams.delete('redirect');
  searchParams.delete('return_to');

  const redirectUrl = getSameOriginPath(
    redirectParam,
    url.origin,
    searchParams,
  );

  if (!code) {
    return redirect(redirectUrl);
  }

  const result = await cart.updateDiscountCodes([code]);
  const headers = cart.setCartId(result.cart.id);

  // Using set-cookie on a 303 redirect will not work if the domain origin have port number (:3000)
  // If there is no cart id and a new cart id is created in the progress, it will not be set in the cookie
  // on localhost:3000
  return redirect(redirectUrl, {
    status: 303,
    headers,
  });
}
