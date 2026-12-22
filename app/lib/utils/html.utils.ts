import sanitizeHtml from 'sanitize-html';

/**
 * Sanitizes merchant-authored HTML. Every attribute is kept except inline event
 * handlers (`onclick`, `onmouseover`, …), which would run as scripts.
 * Docs: https://www.npmjs.com/package/sanitize-html
 */
export const sanitizeMerchantHtml = (html: string | null | undefined) => {
  return sanitizeHtml(html || '', {
    allowedAttributes: false,
    transformTags: {
      '*': (tagName, attribs) => ({
        tagName,
        attribs: Object.fromEntries(
          Object.entries(attribs).filter(([name]) => !/^on/i.test(name)),
        ),
      }),
    },
  });
};
