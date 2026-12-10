// IndexNow lets Bing (which also feeds ChatGPT search and Copilot), Yandex, Seznam and Naver know about new or changed pages within
// minutes instead of waiting for a crawl. The key is public by design: it is served at /<key>.txt (public/) so the engines can check
// that the pings come from this site. scripts/indexnow.mjs sends the changed sitemap URLs after each deploy.
export const INDEXNOW_KEY = "d62375f99864ce3b9fcf84d72dcfe058";
