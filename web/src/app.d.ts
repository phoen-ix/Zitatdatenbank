import type { Lang } from '#lib/i18n/index.js';
import type { Site } from '#lib/server/api.js';

declare global {
  namespace App {
    interface Locals {
      lang: Lang;
      site: Site;
      /** The signed-in admin's name, if the session cookie holds a token the API accepts. */
      admin: string | null;
      /** schema.org data a page's load leaves for the document's <head> (hooks.server.ts writes it). */
      jsonLd?: unknown;
    }
    interface Error {
      message: string;
      /** A translation key for the message, when the error is one of ours. */
      key?: string;
    }
    interface PageData {
      /** What each page tells the layout to put in <head>. */
      seo?: { title: string; description?: string; canonical?: string; noindex?: boolean; type?: 'article' };
      // From the root layout, on every page:
      lang: Lang;
      site: { name: string; totals: Site['totals'] };
      theme: {
        animated: boolean;
        typing_speed: number;
        particle_count: number;
        cursor: string;
        particle?: 'bubble' | 'star' | 'ember';
        pauses: boolean;
      };
    }
  }
}

export {};
