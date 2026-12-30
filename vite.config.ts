import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** The finished build may only load its own files: the browser itself blocks everything else. */
const onlyOwnFiles: Plugin = {
  name: "only-own-files",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: [
          "default-src 'self'",
          "script-src 'self' 'wasm-unsafe-eval'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "media-src 'self' data: blob:",
          "font-src 'self' data:",
          "connect-src 'self' data: blob:",
          "worker-src 'self' blob:",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ].join("; "),
      },
      injectTo: "head-prepend",
    },
  ],
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), onlyOwnFiles],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
