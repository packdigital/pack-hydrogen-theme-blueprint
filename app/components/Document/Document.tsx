import {Links, Meta, Scripts, ScrollRestoration} from 'react-router';
import {PreviewProvider} from '@pack/react';
import {useNonce} from '@shopify/hydrogen';
import type {ReactNode} from 'react';

import {ContextsProvider} from '~/contexts';
import {Layout} from '~/components/Layout';
import {useLocale, useRootLoaderData} from '~/hooks';

import {Favicon} from './Favicon';
import {PlaybookSDK} from './PlaybookSDK';
import {Scripts as RootScripts} from './Scripts';

interface DocumentProps {
  children: ReactNode;
  title?: string;
}

export function Document({children, title}: DocumentProps) {
  const nonce = useNonce();
  const {
    customizerMeta,
    ENV,
    hasPlaybookParams,
    isPreviewModeEnabled,
    siteSettings,
    siteTitle,
    url,
  } = useRootLoaderData();
  const locale = useLocale();
  const keywords =
    siteSettings?.data?.siteSettings?.seo?.keywords?.join(', ') ?? '';

  let canonicalUrl: string | undefined;
  if (url) {
    try {
      const primaryUrl = new URL(ENV.PRIMARY_DOMAIN);
      const routeUrl = new URL(url);
      canonicalUrl = `${primaryUrl.origin}${
        routeUrl.pathname === '/' ? '' : routeUrl.pathname
      }`;
    } catch (error) {
      canonicalUrl = undefined;
    }
  }

  return (
    <html lang={locale.language.toLowerCase()}>
      <head>
        {title && <title>{title}</title>}
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="og:type" content="website" />
        <meta name="og:site_name" content={siteTitle} />
        <meta
          name="og:locale"
          content={`${locale.language.toLowerCase()}_${locale.country.toUpperCase()}`}
        />
        <meta name="keywords" content={keywords} />
        <link rel="canonical" href={canonicalUrl} />
        <Favicon />
        <Meta />
        {/* Without a nonce prop, Links adds the CSP nonce to every <link> on
        the server but not on the client, which fails hydration. Stylesheets
        are allowed by origin, so they don't need it */}
        <Links nonce="" />
        <PlaybookSDK ENV={ENV} hasPlaybookParams={hasPlaybookParams} />
      </head>

      <body>
        <ContextsProvider>
          <PreviewProvider
            customizerMeta={customizerMeta}
            isPreviewModeEnabled={isPreviewModeEnabled}
            siteSettings={siteSettings}
          >
            <Layout key={`${locale.language}-${locale.country}`}>
              {children}
            </Layout>
          </PreviewProvider>
        </ContextsProvider>
        <RootScripts />
        <ScrollRestoration
          nonce={nonce}
          getKey={(location) => {
            const isPdp = location.pathname.startsWith('/products/');
            return isPdp ? location.key : location.pathname;
          }}
        />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

Document.displayName = 'Document';
