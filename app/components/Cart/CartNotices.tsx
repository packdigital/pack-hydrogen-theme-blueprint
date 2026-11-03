import {memo} from 'react';
import type {
  CartWarning,
  UserError,
} from '@shopify/hydrogen/storefront-api-types';

import {useCart} from '~/hooks';

const GENERIC_ERROR =
  'Something went wrong updating your cart. Please try again.';

/*
 * Shows errors and warnings from the latest cart mutation, e.g. a line
 * capped to available stock. Discount warnings are left to CartDiscounts.
 */
export const CartNotices = memo(() => {
  const {error, warnings} = useCart();

  const errorMessages = Array.isArray(error)
    ? (error as UserError[]).map(({message}) => message || GENERIC_ERROR)
    : error
      ? [GENERIC_ERROR]
      : [];
  const warningMessages =
    (warnings as CartWarning[] | null)
      ?.filter(({code}) => !code?.startsWith('DISCOUNT'))
      .map(({message}) => message) || [];
  const messages = [...new Set([...errorMessages, ...warningMessages])];

  return (
    <div aria-live="polite" role="status">
      {messages.length > 0 && (
        <ul className="flex flex-col gap-1 px-4 py-3 text-xs text-red-500">
          {messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  );
});

CartNotices.displayName = 'CartNotices';
