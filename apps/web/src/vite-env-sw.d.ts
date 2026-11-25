/// <reference lib="webworker" />

declare global {
  interface ServiceWorkerGlobalScope {
    /** Injected by vite-plugin-pwa (injectManifest) at build time. */
    __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>;
  }
}
export {};
