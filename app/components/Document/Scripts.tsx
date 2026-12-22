import {memo} from 'react';
import {Script} from '@shopify/hydrogen';

import {useLoadScript, useRootLoaderData} from '~/hooks';

/**
 * Use useLoadScript hook to lazy load third party scripts.
 * Pass an object with script attributes as first argument. `id` is required
 * Pass 'head' as second argument to load script in the head, if required. Otherwise pass 'body' or undefined
 * Pass a boolean as third argument to conditionally load the script.
 */

export const Scripts = memo(() => {
  const {ENV} = useRootLoaderData();

  useLoadScript(
    {
      id: 'gtm-script',
      innerHTML: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
      new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
      j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
      'https://www.googletagmanager.com/gtm.js?id='+i+dl;var n=d.querySelector('script[nonce]');
      n&&j.setAttribute('nonce',n.nonce||n.getAttribute('nonce'));f.parentNode.insertBefore(j,f);
      })(window,document,'script','dataLayer', '${ENV.PUBLIC_GTM_CONTAINER_ID}');`,
    },
    'body',
    !!ENV.PUBLIC_GTM_CONTAINER_ID,
  );

  // ↓ Other third party scripts ↓

  // Example:
  // useLoadScript(
  //   {
  //     id: 'google-script',
  //     src: 'https://www.google.com/someapi.js',
  //   },
  //   'head',
  // );

  return (
    // Adds all env vars prefixed with PUBLIC_ to the window for client-side use
    <Script
      dangerouslySetInnerHTML={{
        // Escape `<` so no value (e.g. the CMS site title) can close the script tag
        __html: `window.ENV = ${JSON.stringify(ENV).replace(/</g, '\\u003c')}`,
      }}
    />
  );
});

Scripts.displayName = 'Scripts';
