const CDN = /^https:\/\/cdn\.dsmcdn\.com\/(?=ty\d+\/)/;
/** Marketplace-hosted photos are 1200px+ originals; their CDN serves a 600px copy, plenty for a product card. Other URLs are returned as they are. */
export const cardImage = (url: string) => url.replace(CDN, "https://cdn.dsmcdn.com/mnresize/600/-/");
