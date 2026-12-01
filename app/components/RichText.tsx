import {forwardRef, useMemo} from 'react';
import clsx from 'clsx';
import sanitizeHtml from 'sanitize-html';

import {isEmptyRichText} from '~/lib/utils';

interface RichTextProps {
  className?: string;
  children: string | null | undefined;
  style?: React.CSSProperties;
}

export const RichText = forwardRef(
  (
    {className = '', children, style}: RichTextProps,
    ref: React.Ref<HTMLDivElement> | undefined,
  ) => {
    // Docs: https://www.npmjs.com/package/sanitize-html
    const sanitizedHtml = useMemo(() => {
      return typeof children === 'string'
        ? sanitizeHtml(children, {
            allowedTags: sanitizeHtml.defaults.allowedTags.concat([
              'img',
              'span',
            ]),
            allowedAttributes: {
              ...sanitizeHtml.defaults.allowedAttributes,
              '*': ['style'],
            },
            allowedStyles: {
              '*': {
                color: [/.*/],
                'background-color': [/.*/],
              },
            },
          })
        : '';
    }, [children]);

    if (isEmptyRichText(sanitizedHtml)) return null;

    return (
      <div
        ref={ref}
        className={clsx(
          'mx-auto flex flex-col [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_a]:underline [&_h1]:mb-6 [&_h1]:text-center [&_h2]:mb-5 [&_h2]:mt-8 [&_h3]:mb-4 [&_h3]:mt-6 [&_h4]:my-4 [&_h5]:mb-4 [&_h5]:mt-2 [&_h6]:mb-4 [&_li>p]:mb-0 [&_li]:mb-2 [&_ol>li]:list-decimal [&_ol]:mb-4 [&_ol]:pl-8 [&_p]:mb-4 [&_table]:relative [&_table]:mb-4 [&_table]:w-full [&_table]:table-fixed [&_table]:border-collapse [&_table]:overflow-x-auto [&_table]:border [&_table]:border-border [&_td>p]:mb-0 [&_td]:border [&_td]:border-border [&_td]:p-3 [&_td]:text-center [&_td]:align-top [&_th>p]:mb-0 [&_th]:border [&_th]:border-border [&_th]:px-2 [&_th]:py-1.5 [&_thead]:bg-neutralLightest [&_ul>li]:list-disc [&_ul]:mb-4 [&_ul]:pl-8',
          className,
        )}
        dangerouslySetInnerHTML={{
          __html: sanitizedHtml,
        }}
        style={style}
      />
    );
  },
);

RichText.displayName = 'RichText';
