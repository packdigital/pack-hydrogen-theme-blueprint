import {createContentSecurityPolicy} from '@shopify/hydrogen';

/**
 * Content Security Policy for every document response.
 *
 * Scripts are trusted by nonce, with 'strict-dynamic': a script that carries
 * the per-request nonce (React Router's scripts, Hydrogen's <Script>, and
 * anything loadScript() injects) may load further scripts, so third-party
 * loaders such as GTM keep working without listing every host they pull in.
 *
 * Other resource types are trusted by origin. Add a storefront's own vendors
 * to CSP_SOURCES below. GTM tags that call other services may need their
 * origins in `connect`, and GTM "Custom JavaScript" variables also need
 * 'unsafe-eval' in `script`.
 *
 * Mode comes from the CSP_MODE env variable:
 * - 'report-only' (default): sends Content-Security-Policy-Report-Only, so
 *   violations are logged in the browser console (and sent to CSP_REPORT_URI
 *   if set) but nothing is blocked. Tune the sources here, then enforce.
 * - 'enforce': sends Content-Security-Policy and blocks violations.
 * - 'off': sends no policy.
 */

type CspSources = {
  connect?: string[];
  font?: string[];
  frame?: string[];
  style?: string[];
};

export const CSP_SOURCES: Record<string, CspSources> = {
  pack: {
    // Customizer overlay talks to the Pack API
    connect: ['https://app.packdigital.com'],
  },
  google: {
    // GTM, GA4 and Google Ads
    connect: [
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://*.googletagmanager.com',
      'https://*.g.doubleclick.net',
      'https://*.google.com',
    ],
    frame: ['https://*.googletagmanager.com', 'https://td.doubleclick.net'],
  },
  recaptcha: {
    // FormBuilder section
    frame: ['https://www.google.com', 'https://recaptcha.google.com'],
  },
  meta: {
    connect: ['https://*.facebook.com', 'https://connect.facebook.net'],
    frame: ['https://*.facebook.com'],
  },
  tiktok: {
    connect: ['https://*.tiktok.com', 'https://*.tiktokw.us'],
  },
  klaviyo: {
    // Klaviyo onsite forms load their own styles and fonts
    connect: ['https://*.klaviyo.com'],
    font: ['https://*.klaviyo.com'],
    style: ['https://*.klaviyo.com'],
  },
  elevar: {
    connect: ['https://*.getelevar.com'],
  },
  playbook: {
    // Direct API calls when PUBLIC_PLAYBOOK_PROXY_ENABLED=false
    connect: ['https://*.heyplaybook.com'],
  },
  videoEmbeds: {
    // VideoEmbed section
    frame: [
      'https://www.youtube.com',
      'https://www.youtube-nocookie.com',
      'https://player.vimeo.com',
    ],
  },
};

// Origins allowed to frame the storefront: Pack's Customizer preview
const FRAME_ANCESTORS = ["'self'", 'https://app.packdigital.com'];

export type CspMode = 'report-only' | 'enforce' | 'off';

const getOrigin = (url?: string) => {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

const collect = (key: keyof CspSources, extra: (string | null)[] = []) => {
  const sources = Object.values(CSP_SOURCES).flatMap(
    (source) => source[key] || [],
  );
  return [...new Set([...sources, ...extra.filter((s): s is string => !!s)])];
};

export const getCspMode = (env: Env): CspMode => {
  const mode = env.CSP_MODE?.trim().toLowerCase();
  return mode === 'enforce' || mode === 'off' ? mode : 'report-only';
};

/**
 * Builds the policy for one request
 * @returns nonce and NonceProvider for rendering, plus the header to set
 * (null when CSP_MODE is 'off')
 */
export const createCsp = (env: Env) => {
  const mode = getCspMode(env);

  const {nonce, header, NonceProvider} = createContentSecurityPolicy({
    shop: {
      checkoutDomain: env.PUBLIC_CHECKOUT_DOMAIN,
      storeDomain: env.PUBLIC_STORE_DOMAIN,
    },
    scriptSrc: [
      "'self'",
      "'strict-dynamic'",
      // Ignored by browsers that support 'strict-dynamic'; a fallback for
      // older ones, which would otherwise block every third-party script
      'https:',
    ],
    styleSrc: collect('style'),
    connectSrc: collect('connect', [
      getOrigin(env.PUBLIC_BLOTOUT_EDGE_URL),
      getOrigin(env.PLAYBOOK_PLATFORM_URL),
    ]),
    frameSrc: ["'self'", ...collect('frame')],
    fontSrc: ["'self'", 'data:', 'https://cdn.shopify.com', ...collect('font')],
    // Product, CMS and pixel images and videos come from many hosts, and
    // limiting them adds little protection
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    mediaSrc: ["'self'", 'blob:', 'https:'],
    objectSrc: ["'none'"],
    frameAncestors: FRAME_ANCESTORS,
    ...(env.CSP_REPORT_URI ? {reportUri: [env.CSP_REPORT_URI]} : {}),
  });

  return {
    nonce,
    NonceProvider,
    headerName:
      mode === 'enforce'
        ? 'Content-Security-Policy'
        : 'Content-Security-Policy-Report-Only',
    header: mode === 'off' ? null : header,
  };
};
