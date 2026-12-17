import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import icon from "astro-icon";
import metaTags from "astro-meta-tags";
import { defineConfig } from "astro/config";
import indexNow from "./src/integrations/indexNow";

import tailwindcss from "@tailwindcss/vite";
import { config } from "./src/config.ts";

/** Страницы «только по ссылке»: не попадают в sitemap и, значит, в IndexNow. */
const HIDDEN_PAGES = ["/foto-idel-q7x4k9m2/"]; // вместе со всеми вложенными

// https://astro.build/config
export default defineConfig({
  site: config.site.url,
  prefetch: {
    defaultStrategy: "viewport",
    prefetchAll: true,
  },

  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !HIDDEN_PAGES.some((p) => page.includes(p)),
    }),
    icon(),
    metaTags(),
    indexNow({
      key: "id123eanoXJFJQl",
      enabled: true,
    }),
  ],
  output: "static",
  trailingSlash: "always",
  vite: {
    plugins: [tailwindcss()],

  },
});
