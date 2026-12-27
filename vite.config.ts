import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/**
 * La version « collection seule » (/pokemon/) a son propre manifeste PWA : on
 * retire celui de Patrimoine que VitePWA ajoute à toutes les pages.
 */
function pokemonManifest(): Plugin {
  return {
    name: "pokemon-manifest",
    enforce: "post",
    transformIndexHtml: {
      order: "post",
      handler: (html, ctx) =>
        ctx.path.includes("/pokemon/")
          ? html.replace(/<link rel="manifest" href="[^"]*\/manifest\.webmanifest">/, "")
          : html,
    },
  };
}

// https://vite.dev/config/
// base = '/patrimoine/' en build pour GitHub Pages (https://<user>.github.io/patrimoine/)
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/patrimoine/" : "/",
  build: {
    rolldownOptions: {
      // Deux apps dans le même site : Patrimoine (/) et la collection seule (/pokemon/)
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        pokemon: fileURLToPath(new URL("./pokemon/index.html", import.meta.url)),
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "pokemon/icon.svg", "pokemon/app.webmanifest"],
      // Hors ligne, /pokemon/ ne doit pas retomber sur la page Patrimoine.
      workbox: { navigateFallbackDenylist: [/\/pokemon(\/|$)/] },
      manifest: {
        name: "Patrimoine",
        short_name: "Patrimoine",
        description: "Suivi de patrimoine et de collection",
        lang: "fr",
        theme_color: "#0e1116",
        background_color: "#0e1116",
        display: "standalone",
        icons: [
          {
            src: "favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
    }),
    pokemonManifest(), // après VitePWA, qui ajoute la balise à retirer
  ],
}));
