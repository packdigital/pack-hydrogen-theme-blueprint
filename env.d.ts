/// <reference types="vite/client" />
/// <reference types="react-router" />
/// <reference types="@shopify/oxygen-workers-types" />
/// <reference types="@shopify/hydrogen/react-router-types" />

import type {
  CustomerAccount,
  HydrogenCart,
  Storefront,
} from '@shopify/hydrogen';
import type {Pack} from '@pack/hydrogen';

import type {OxygenEnv} from '~/lib/server-utils/oxygen.server';
import type {Admin} from '~/lib/admin-api-api';

import type {HydrogenSession} from './server';

declare global {
  /**
   * A global `process` object is only available during build to access NODE_ENV.
   */
  const process: {env: {NODE_ENV: 'production' | 'development'}};

  /**
   * Declare expected Env parameter in fetch handler.
   */
  interface Env {
    /** 'report-only' (default), 'enforce' or 'off'. See csp.server.ts */
    CSP_MODE?: string;
    /** Optional endpoint that receives CSP violation reports */
    CSP_REPORT_URI?: string;
    PACK_PUBLIC_TOKEN: string;
    PACK_SECRET_TOKEN: string;
    PACK_STOREFRONT_ID: string;
    PRIMARY_DOMAIN: string;
    PRIVATE_ADMIN_API_TOKEN: string;
    PRIVATE_SHOPIFY_CHECKOUT_DOMAIN?: string;
    PRIVATE_STOREFRONT_API_TOKEN: string;
    PUBLIC_CHECKOUT_DOMAIN: string;
    PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID: string;
    PUBLIC_CUSTOMER_ACCOUNT_API_URL: string;
    PUBLIC_BLOTOUT_EDGE_URL?: string;
    PUBLIC_PACK_CONTENT_ENVIRONMENT?: string;
    PUBLIC_STORE_DOMAIN: string;
    PUBLIC_STOREFRONT_API_TOKEN: string;
    PUBLIC_STOREFRONT_ID: string;
    SESSION_SECRET: string;
    SHOP_ID: string;
    PLAYBOOK_PLATFORM_URL?: string;
  }

  interface Window {
    ENV?: Record<string, string>;
    unHover?: ReturnType<typeof setTimeout> | null;
    __pack_is_cart_ready?: boolean;
    __pack_cart_status?: string;
    dataLayer?: any[];
    // Elevar
    ElevarDataLayer?: any[];
    ElevarInvalidateContext?: () => void;
    // Meta pixel
    fbq?: Function;
    // TikTok pixel
    ttq?: Record<string, any>;
    // Fueled
    fueled?: any;
    fueledConfig?: Record<string, any>;
    // Klaviyo
    klaviyo?: any;
    // Blotout
    edgetag?: Function;
    OneTrust?: any;
  }
}

/**
 * Declare local additions to `AppLoadContext` to include the session utilities we injected in `server.ts`.
 */
declare module 'react-router' {
  export interface AppLoadContext {
    session: HydrogenSession;
    storefront: Storefront;
    admin: Admin;
    env: Env;
    pack: Pack;
    oxygen: OxygenEnv;
    cart: HydrogenCart;
    customerAccount: CustomerAccount;
  }
}
