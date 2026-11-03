import {renderToReadableStream} from 'react-dom/server';
import {ServerRouter} from 'react-router';
import {isbot} from 'isbot';
import type {EntryContext, HandleErrorFunction} from 'react-router';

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
) {
  const body = await renderToReadableStream(
    <ServerRouter context={reactRouterContext} url={request.url} />,
    {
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
  return new Response(body, {
    headers: responseHeaders,
    status: responseStatusCode,
  });
}
