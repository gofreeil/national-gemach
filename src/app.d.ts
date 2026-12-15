// See https://svelte.dev/docs/kit/types#app.d.ts
import type { DefaultSession } from '@auth/sveltekit';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			auth: () => Promise<import('@auth/sveltekit').Session | null>;
			/** "התחבר כ…" (lib/server/viewAs.ts): בצפייה — אורח, או האדם שהסשן הוחלף אליו (לקריאה בלבד) */
			viewAs?: { guest: boolean; id: string; name: string };
			/** בצפייה: הסשן האמיתי של המנהל/ת (להחלפה ולחזרה, /api/view-as) */
			realAuth?: () => Promise<import('@auth/sveltekit').Session | null>;
		}
		interface PageData {
			session?: import('@auth/sveltekit').Session | null;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

declare module '@auth/core/types' {
	interface Session {
		user: {
			id: string;
			provider?: string;
			phone?: string;
			strapiJwt?: string;
		} & DefaultSession['user'];
	}
}

declare module '@auth/core/jwt' {
	interface JWT {
		dbUserId?: string;
		provider?: string;
		phone?: string;
		strapiJwt?: string;
		/** מתי נמשכה תמונת הפרופיל מ-Strapi לאחרונה (userAvatar.ts) */
		avatarAt?: number;
	}
}

export {};
