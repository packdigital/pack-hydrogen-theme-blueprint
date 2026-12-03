import {renderToReadableStream} from 'react-dom/server';
import {ServerRouter} from 'react-router';
import {isbot} from 'isbot';
import type {
  AppLoadContext,
  EntryContext,
  HandleErrorFunction,
} from 'react-router';

import {createCsp} from '~/lib/server-utils/csp.server';
import {reportError} from '~/lib/utils';

/**
 * Loader and action errors; requests the client aborted are not errors
 */
export const handleError: HandleErrorFunction = (error, {request}) => {
  if (request.signal.aborted) return;
  reportError(error, {source: 'loader/action', url: request.url});
};

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  reactRouterContext: EntryContext,
  context: AppLoadContext,
) {
  const {nonce, NonceProvider, header, headerName} = createCsp(context.env);

  const body = await renderToReadableStream(
    <NonceProvider>
      <ServerRouter
        context={reactRouterContext}
        url={request.url}
        nonce={nonce}
      />
    </NonceProvider>,
    {
      nonce,
      signal: request.signal,
      onError(error) {
        reportError(error, {source: 'render', url: request.url});
        responseStatusCode = 500;
      },
    },
  );

  if (isbot(request.headers.get('user-agent'))) {
    await body.allReady;
  }

  responseHeaders.set('Content-Type', 'text/html');
  if (header) responseHeaders.set(headerName, header);
  // Any uncaught server error — whether it originated in a loader (React
  // Router hands us a 500 here) or during render (onError above) — is
  // temporary. Signal 503 + Retry-After so crawlers back off and re-crawl
  // instead of caching the error page in the SERP.
  if (responseStatusCode >= 500) {
    responseStatusCode = 503;
    responseHeaders.set('Retry-After', '60');
  }
  return new Response(body, {
    headers: responseHeaders,
    status: responseStatusCode,
  });
}
