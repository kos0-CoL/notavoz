import type { CapacitorConfig } from "@capacitor/cli";

// Optional: open a fixed server and skip the setup screen.
// Example: CAPACITOR_SERVER_URL=https://notavoz.up.railway.app npm run android:sync
const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: "app.notavoz.mobile",
  appName: "NotaVoz",
  webDir: "capacitor/www",
  android: {
    allowMixedContent: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  ...(serverUrl ? { server: { url: serverUrl, cleartext: false } } : {}),
};

export default config;
