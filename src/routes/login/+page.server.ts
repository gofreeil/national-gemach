import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { oauthEnabled } from '../../auth';
import { getStrapiMe, bestStrapiName, friendlyName } from '$lib/server/strapiAuth';

// מספר הוואטסאפ של אדמין הרשת (כפתור "נתקלת בבעיה?"): מקור אחד באתר הקהילה, עם גיבוי קבוע
let supportWaCache: { at: number; wa: string } | null = null;
async function fetchSupportWa(): Promise<string> {
	if (supportWaCache && Date.now() - supportWaCache.at < 5 * 60_000) return supportWaCache.wa;
	let wa = '972508750632';
	try {
		const r = await fetch('https://community.gofreeil.com/api/support-wa', { signal: AbortSignal.timeout(1500) });
		const j = (await r.json()) as { wa?: string };
		if (j?.wa && /^\d{11,13}$/.test(j.wa)) wa = j.wa;
	} catch { /* נשאר הגיבוי */ }
	supportWaCache = { at: Date.now(), wa };
	return wa;
}

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const session = await locals.auth();
	// רק נתיב פנימי — הגנה מ-open-redirect
	const raw = url.searchParams.get('redirect') ?? '/';
	const redirectTo = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
	if (session?.user) throw redirect(302, redirectTo);

	// זיהוי מראש דרך העוגייה המשותפת gofreeil-auth (.gofreeil.com): מי שכבר מחובר
	// באתר אחר של יוצאים לחירות רואה "המשך כ-<שם>" בלחיצה אחת. עוגייה מתה או
	// חסרה → null, וכפתור ה-SSO מוצג כאפשרות משנית בלבד (לא כהבטחה שתיכשל).
	let ssoName: string | null = null;
	const sharedJwt = cookies.get('gofreeil-auth');
	if (sharedJwt) {
		try {
			const me = await getStrapiMe(sharedJwt);
			if (me?.email) ssoName = friendlyName(bestStrapiName(me), me.email) || 'חבר הקהילה';
		} catch {
			/* Strapi לא זמין — מציגים את הדף הרגיל */
		}
	}

	return { supportWa: await fetchSupportWa(),
		redirectTo,
		ssoName,
		error: url.searchParams.get('error') ?? null,
		// כפתור Google/Facebook מוצג רק אם הספק באמת מוגדר (מפתחות ב-env)
		oauth: oauthEnabled
	};
};
