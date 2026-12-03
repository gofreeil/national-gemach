// ============================================================
// התנתקות מפורשת ברשת. רק לחיצה על "התנתקות" כותבת את העוגייה gofreeil-signout
// (על .gofreeil.com), ורק היא מנתקת אתרים אחרים. עוגייה משותפת שנעלמה מסיבה אחרת
// (פקיעה, ניקוי) לא מנתקת אף אחד — האתר שיש לו סשן פשוט משחזר אותה.
// הערך הוא זמן ההתנתקות; סימון השיתוף של כל אתר הוא הזמן שבו הסשן שלו שותף.
// ============================================================
import type { Cookies } from '@sveltejs/kit';

export const SIGNOUT_COOKIE = 'gofreeil-signout';

export function markSignedOut(cookies: Cookies, url: URL): void {
	const onNetwork = url.hostname === 'gofreeil.com' || url.hostname.endsWith('.gofreeil.com');
	const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
	cookies.set(SIGNOUT_COOKIE, String(Date.now()), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !local,
		maxAge: 60 * 60 * 24 * 365,
		...(onNetwork ? { domain: '.gofreeil.com' } : {})
	});
}

/** האם מישהו לחץ "התנתקות" אחרי שהסשן הזה שותף עם הרשת (mark = ערך סימון השיתוף). */
export function signedOutSince(cookies: Cookies, mark: string | undefined): boolean {
	return Number(cookies.get(SIGNOUT_COOKIE) ?? 0) > Number(mark ?? 0);
}
