export const SITE_SETTINGS_QUERY = `
  query SiteSettings($version: Version, $language: String, $country: String) @inContext(language: $language, country: $country) {
    siteSettings(version: $version) {
      id
      status
      settings
      publishedAt
      createdAt
      updatedAt
      favicon
      seo {
        title
        description
        keywords
        image
      }
    }
  }
` as const;

export const PRODUCT_GROUPINGS_BY_HANDLES_QUERY = `
  query ProductGroupingsByHandles($handles: [String!]!) {
    groupsByProductHandles(handles: $handles) {
      id
      title
      description
      products {
        handle
        id
      }
      subgroups {
        id
        title
        description
        products {
          handle
          id
        }
      }
    }
  }
` as const;

export const SECTION_FRAGMENT = `
  fragment SectionFragment on Section {
    id
    title
    status
    data
    styles
    publishedAt
    createdAt
    updatedAt
    parentContentType
  }
` as const;
