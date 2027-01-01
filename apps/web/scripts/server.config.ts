// Oppsett for skript som kjører nettappens serverkode utenfor Next. «server-only» finnes bare i Next, så
// den pekes til den tomme modulen Next selv bruker på serveren.
import { createRequire } from "node:module";
import { mergeConfig } from "vitest/config";
import rootConfig from "../../../vitest.config";

const require = createRequire(import.meta.url);

export default mergeConfig(rootConfig, {
  resolve: {
    alias: { "server-only": require.resolve("next/dist/compiled/server-only/empty.js") },
  },
});
