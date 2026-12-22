import {SECTION_FRAGMENT} from './settings';

export const COLLECTION_PAGE_QUERY = `
  query CollectionPage($handle: String!, $version: Version, $cursor: String, $language: String, $country: String) @inContext(language: $language, country: $country) {
    collectionPage: collectionPageByHandle(handle: $handle, version: $version) {
      id
      handle
      status
      sections(first: 25, after: $cursor) {
        nodes {
          ...SectionFragment
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
      seo {
        title
        description
        image
        keywords
        noFollow
        noIndex
      }
      template {
        id
        title
        type
        status
        publishedAt
        createdAt
        updatedAt
      }
      publishedAt
      createdAt
      updatedAt
    }
  }
  ${SECTION_FRAGMENT}
` as const;

export const CMS_COLLECTION_PAGES_BY_HANDLES_QUERY = `
  query CmsCollectionPagesByHandles($handles: [String!]!, $version: Version) {
    collectionPages: collectionPagesByHandles(
      handles: $handles
      version: $version
    ) {
      seo {
        noIndex
      }
    }
  }
` as const;
