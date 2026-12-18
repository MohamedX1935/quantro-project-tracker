import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "node:fs";
import type { Plugin } from "vite";

/**
 * Remplit public/sw.js au build : identifiant de version et liste complète des fichiers
 * générés, pour que l'application entière (écrans à la demande compris) fonctionne hors ligne.
 */
function quantroServiceWorker(): Plugin {
  let outDir = "dist";
  const assets: string[] = [];
  const offlineDbAssets: string[] = [];
  return {
    name: "quantro-sw",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    generateBundle(_options, bundle) {
      const wanted = (f: string) =>
        f.startsWith("assets/") &&
        // SQLite WebAssembly du hors ligne complet (Lot 9) : plusieurs Mo, utile seulement aux
        // comptes avec l'option. Mis en cache à la première ouverture (cache d'exécution du SW).
        !/\.wasm$/.test(f) &&
        !/wa-sqlite/.test(f) &&
        // Polices : seuls les sous-ensembles latins en woff2 servent au français
        (!/\.(woff2?|ttf)$/.test(f) || (/\.woff2$/.test(f) && /-latin-(ext-)?(wght|opsz|[0-9])/.test(f)));
      assets.push(...Object.keys(bundle).filter(wanted).map((f) => `/${f}`));
      offlineDbAssets.push(
        ...Object.keys(bundle)
          .filter((f) => f.startsWith("assets/") && /wa-sqlite-async-.*\.(js|wasm)$/.test(f) && !/^assets\/mc-/.test(f))
          .map((f) => `/${f}`),
      );
    },
    closeBundle() {
      const swPath = path.resolve(outDir, "sw.js");
      if (!fs.existsSync(swPath)) return;
      const buildId = Date.now().toString(36);
      const sw = fs
        .readFileSync(swPath, "utf8")
        .replace("__QUANTRO_BUILD_ID__", buildId)
        .replace("/* __QUANTRO_ASSETS__ */ []", JSON.stringify(assets.sort()))
        .replace("/* __QUANTRO_OFFLINE_DB_ASSETS__ */ []", JSON.stringify(offlineDbAssets.sort()));
      fs.writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react(), quantroServiceWorker()],
  // PowerSync (Lot 9) : SQLite en WebAssembly exécuté dans des workers ES.
  optimizeDeps: {
    exclude: ["@powersync/web", "@journeyapps/wa-sqlite"],
  },
  worker: {
    format: "es",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Bibliothèques stables dans des fichiers séparés : mises en cache par le navigateur
        // d'un déploiement à l'autre, et paquet principal plus léger.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) {
            return "vendor-react";
          }
          if (id.includes("@supabase")) return "vendor-supabase";
          // Radix n'est pas regroupé : chaque écran ne charge que les composants qu'il utilise
          // (la page de connexion évitait ainsi ~27 Kio de JavaScript inutilisé).
          return undefined;
        },
      },
    },
  },
});
