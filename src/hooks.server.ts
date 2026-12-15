import { handle as authHandle } from './auth';
import { shareSessionHandle } from '$lib/server/sharedSession';
import { ssoAutoAdopt } from '$lib/server/ssoAdopt';
import { classifyAgent, recordVisit } from '$lib/server/visitStats';
import { LEGACY_VIEW_COOKIES, VIEW_AS_COOKIE, parseViewAs, setViewAs } from '$lib/server/viewAs';
import { displayName, resolveViewAsTarget, sessionFor } from '$lib/server/viewAsAuth';
import { sequence } from '@sveltejs/kit/hooks';
import { json, type Handle } from '@sveltejs/kit';

// נתיבי סריקה של בוטים (וורדפרס/PHP/קבצי סודות) — לאתר הזה אין אף אחד מהם. בלי הקיצור כל
// ניסיון כזה מרנדר את דף ה-404 המלא (כולל ה-layout) ועולה זמן CPU; עונים בשורה אחת, ו-s-maxage
// נותן ל-CDN של Vercel לזכור את התשובה כך שחזרה על אותו נתיב לא מגיעה לפונקציה.
const JUNK_PATH =
	/\.(?:php\d*|aspx?|jsp|cgi)$|^\/(?:wp-[^/]*|wordpress|phpmyadmin|cgi-bin|\.env[^/]*|\.git|\.aws|\.ssh)(?:\/|$)/i;

// עוגיית הסשן של Auth.js (גם בגרסה המאובטחת __Secure-, וגם כשהיא מפוצלת ל-.0/.1)
const SESSION_COOKIE = /(?:^|;\s*)[^=;\s]*session-token[^=;]*=/;

/**
 * מבקר בלי עוגיית סשן הוא אנונימי בהכרח, ו-Auth.js היה מחזיר לו null בכל מקרה — אבל רק אחרי
 * שבנה את כל ההגדרות מחדש (וזה קורה בכל בקשה, גם של בוטים). בלי עוגייה — null מיד.
 * רץ אחרי authHandle, כך שנתיבי /auth/* (התחברות) ממשיכים להיות מטופלים כרגיל.
 */
const skipAuthWhenAnonymous: Handle = async ({ event, resolve }) => {
	if (!SESSION_COOKIE.test(event.request.headers.get('cookie') ?? '')) {
		event.locals.auth = async () => null;
	}
	return resolve(event);
};

/** בקשות שמותרות גם בצפייה בשם אדם אחר: החלפה/חזרה, והתחברות/התנתקות של Auth.js */
const VIEW_AS_OPEN_PATH = /^\/(?:api\/view-as|auth)(?:\/|$)/;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** תשובה לבקשת שינוי בזמן צפייה: הסבר ברור, בפורמט שהמסך ששלח אותה יודע להציג */
function readOnlyResponse(request: Request, name: string): Response {
	const message = `👁️ זו צפייה בשם ${name}, לקריאה בלבד: שום שינוי לא נשמר ושום דבר לא נשלח בשמו/ה. כדי לפעול — "חזרה" בפס שבפינת המסך.`;
	// form action של SvelteKit (use:enhance) — failure, כדי שהטופס יציג את ההודעה (form.error / form.message)
	if (request.headers.get('x-sveltekit-action') === 'true') {
		return json({ type: 'failure', status: 403, data: JSON.stringify([{ error: 1, message: 1 }, message]) });
	}
	const accept = request.headers.get('accept') ?? '';
	if (accept.includes('text/html') && !accept.includes('application/json')) {
		const safe = message.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
		return new Response(`<!doctype html><meta charset="utf-8"><body dir="rtl" style="font-family:sans-serif;padding:2em"><p>${safe}</p><p><a href="javascript:history.back()">← חזרה</a></p>`, {
			status: 403,
			headers: { 'content-type': 'text/html; charset=utf-8' }
		});
	}
	return json({ success: false, ok: false, error: message, message }, { status: 403 });
}

/**
 * "התחבר כ…" (viewAs.ts), לפני Auth.js: מוחקים את עוגיית המסכה הישנה, ומבטלים את הצפייה
 * בהתנתקות (POST /auth/signout) ואת מצב האורח בכניסה להתחברות (/login, /auth/*).
 * כאן ולא ב-viewAsHandle, כי Auth.js עונה בעצמו על /auth/signin|callback|signout.
 */
const viewAsPreAuth: Handle = async ({ event, resolve }) => {
	const { cookies, url, request } = event;
	for (const old of LEGACY_VIEW_COOKIES) if (cookies.get(old) !== undefined) cookies.delete(old, { path: '/' });
	const choice = parseViewAs(cookies.get(VIEW_AS_COOKIE));
	if (choice) {
		const path = url.pathname;
		const signOut = request.method === 'POST' && path === '/auth/signout';
		const signIn = choice.guest && (path === '/login' || path.startsWith('/auth/'));
		if (signOut || signIn) setViewAs(cookies, null);
	}
	return resolve(event);
};

/**
 * "התחבר כ…" (viewAs.ts): מחליפים את הסשן עצמו, ולכן כל דף ו-API רואים את האדם הנבחר בדיוק כמו
 * שהוא/היא — בלי קוד מיוחד בדפים. אורח = אין סשן. בשם אדם אחר — קריאה בלבד: בקשות שינוי נעצרות כאן.
 * העוגייה לבדה לא נותנת כלום: ההרשאה נבדקת בכל בקשה מול הסשן האמיתי (viewAsAuth.ts).
 */
const viewAsHandle: Handle = async ({ event, resolve }) => {
	const { cookies } = event;
	const choice = parseViewAs(cookies.get(VIEW_AS_COOKIE));
	if (!choice) return resolve(event);

	const realAuth = event.locals.auth;
	event.locals.realAuth = realAuth;

	if (choice.guest) {
		event.locals.auth = async () => null;
		event.locals.viewAs = { guest: true, id: '', name: '' };
		return resolve(event);
	}

	let real = null;
	try { real = await realAuth(); } catch { /* סשן לא קריא */ }
	const target = await resolveViewAsTarget(real, choice.id).catch(() => null);
	if (!real || !target) {
		setViewAs(cookies, null);
		return resolve(event);
	}
	const name = displayName(target);
	event.locals.viewAs = { guest: false, id: String(target.id), name };
	if (!READ_METHODS.has(event.request.method) && !VIEW_AS_OPEN_PATH.test(event.url.pathname)) {
		console.info(`[view-as] read-only: blocked ${event.request.method} ${event.url.pathname}`);
		return readOnlyResponse(event.request, name);
	}
	const session = sessionFor(target, real.expires);
	event.locals.auth = async () => session;
	return resolve(event);
};

/**
 * נתיב תמונות הפרסומות - ציבורי לחלוטין ולא תלוי-משתמש, ולכן עוקף את
 * שרשרת ה-auth: @auth/sveltekit מוסיף Set-Cookie לכל תשובה, ו-Vercel לעולם
 * לא שומר בקאש הקצה תשובה שנושאת עוגייה. בלי העקיפה ה-CDN היה מחזיר MISS
 * בכל בקשת תמונה, והבייטים היו יוצאים מה-origin מחדש בכל פעם - כלומר כל
 * התועלת שבמעבר לכתובות הייתה אובדת (נמדד ואומת באתר "קהילה בשכונה").
 */
const PUBLIC_IMAGE_PATH = /^\/api\/ad-image\/[^/]+\/[^/]+$/;

/**
 * עוטפים את ה-handle של Auth.js ב-try/catch: אם ה-JWT בעוגייה לא תקין
 * (למשל AUTH_SECRET שונה) @auth/sveltekit עלול לזרוק ולהפיל את כל הדפים.
 * הפתרון: אם זרק — ממשיכים כמשתמש אנונימי.
 */
const appHandle: Handle = async ({ event, resolve }) => {
	if (event.request.method === 'GET' && JUNK_PATH.test(event.url.pathname)) {
		return new Response('Not found', {
			status: 404,
			headers: {
				'content-type': 'text/plain; charset=utf-8',
				'cache-control': 'public, s-maxage=86400'
			}
		});
	}
	if (PUBLIC_IMAGE_PATH.test(event.url.pathname)) {
		event.locals.auth = async () => null;
		return await resolve(event);
	}

	// ספירת פניות חודשיות לפאנל האדמין: עמודים ציבוריים בלבד.
	// נספרים גם מסמכי HTML (טעינה ראשונה) וגם בקשות data (ניווט צד-לקוח).
	// סורקים (מנועי חיפוש ובוטים של AI) נספרים גם כשהם שולחים Accept: */*
	// ולא text/html — אחרת דווקא הם, שרק המונה הזה רואה, היו נופלים בחוץ.
	const rid = event.route.id;
	if (
		rid &&
		event.request.method === 'GET' &&
		!rid.startsWith('/api') &&
		!rid.startsWith('/admin')
	) {
		const ua = event.request.headers.get('user-agent') ?? '';
		const wantsPage =
			event.isDataRequest || (event.request.headers.get('accept') ?? '').includes('text/html');
		if (wantsPage || classifyAgent(ua)) {
			try { recordVisit(ua); } catch { /* סטטיסטיקה לא מפילה דף */ }
		}
	}

	try {
		return await sequence(viewAsPreAuth, ssoAutoAdopt, authHandle, skipAuthWhenAnonymous, viewAsHandle, shareSessionHandle)({ event, resolve });
	} catch (err) {
		console.warn('[hooks] auth handle threw - continuing anonymously:', err);
		if (!event.locals.auth) {
			event.locals.auth = async () => null;
		}
		return await resolve(event);
	}
};

export const handle: Handle = appHandle;
