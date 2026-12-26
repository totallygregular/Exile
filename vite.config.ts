import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const url = env.VITE_SUPABASE_URL,
    key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (
    (url || key || process.env.EXILE_PAGES) &&
    (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url || "") ||
      !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key || ""))
  )
    throw Error(
      "Cloud builds require the Exile Supabase URL and an sb_publishable_ key.",
    );
  return {
    plugins: [
      react(),
      VitePWA({
        registerType: "autoUpdate",
        manifest: {
          name: "Exile · Wraeclast Companion",
          short_name: "Exile",
          display: "standalone",
          theme_color: "#0b0d10",
          background_color: "#0b0d10",
          icons: [192, 512].map((n) => ({
            src: "/icon-" + n + ".png",
            sizes: n + "x" + n,
            type: "image/png",
          })),
        },
        workbox: {
          globPatterns: [
            "**/*.{html,css,js,png,webp,svg,woff2}",
            "passives-*.json",
            "stash-index.json",
            "architect-*.json",
          ],
          navigateFallbackDenylist: [/^\/api\//],
        },
      }),
    ],
    server: {
      host: "127.0.0.1",
      proxy: {
        "/api": { target: "http://127.0.0.1:7321", changeOrigin: false },
      },
    },
  };
});
