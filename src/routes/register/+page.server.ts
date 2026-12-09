import { redirect, fail } from '@sveltejs/kit';
import { StrapiAuthError, strapiLogin, strapiRegister } from '$lib/server/strapiAuth';
import type { PageServerLoad, Actions } from './$types';
import { oauthEnabled } from '../../auth';

export const load: PageServerLoad = async ({ locals, url }) => {
	const session = await locals.auth();
	// רק נתיב פנימי — הגנה מ-open-redirect
	const raw = url.searchParams.get('redirect') ?? '/';
	const redirectTo = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
	if (session?.user) throw redirect(302, redirectTo);
	return {
		redirectTo,
		// כפתור Google/Facebook מוצג רק אם הספק באמת מוגדר (מפתחות ב-env)
		oauth: oauthEnabled
	};
};

type RegisterFailure = {
	kind: 'taken' | 'email' | 'password' | 'service' | 'other';
	status: number;
	detail: string;
};

/** מה Strapi אמר על הרשמה שנכשלה — מתוך גוף ה-JSON שלו. הודעות באנגלית, לכן מסווגים לפי תוכן. */
function registerFailure(err: unknown): RegisterFailure {
	if (!(err instanceof StrapiAuthError)) {
		return { kind: 'service', status: 0, detail: String((err as Error)?.message ?? err).slice(0, 200) };
	}
	let detail = err.body;
	let paths: string[] = [];
	try {
		const j = JSON.parse(err.body);
		detail = String(j?.error?.message ?? detail);
		paths = ((j?.error?.details?.errors ?? []) as { path?: string[] }[]).map((x) => (x.path ?? []).join('.'));
	} catch {
		// גוף שאינו JSON — מסווגים לפי הטקסט הגולמי
	}
	detail = detail.slice(0, 200);
	if (err.isOutage) return { kind: 'service', status: err.status, detail };
	// "Email or Username are already taken" — Strapi לא אומר איזה מהשניים
	if (/already taken|already in use/i.test(detail)) return { kind: 'taken', status: err.status, detail };
	if (paths.includes('email') || /email/i.test(detail)) return { kind: 'email', status: err.status, detail };
	if (paths.includes('password') || /password/i.test(detail)) return { kind: 'password', status: err.status, detail };
	return { kind: 'other', status: err.status, detail };
}

/** הרשמה אחת; תקלת שרת/רשת מקבלת ניסיון חוזר אחד אחרי 1.5 שניות. null = הצליח */
async function tryRegister(username: string, email: string, password: string): Promise<RegisterFailure | null> {
	for (let attempt = 1; ; attempt++) {
		try {
			await strapiRegister(username, email, password);
			return null;
		} catch (err) {
			const f = registerFailure(err);
			if (f.kind === 'service' && attempt === 1) {
				await new Promise((r) => setTimeout(r, 1500));
				continue;
			}
			return f;
		}
	}
}

// כל כשל מחזיר אותם שדות בדיוק: TS מאחד את הטיפוסים של ה-return ו"בולע" שדה שמופיע רק בחלק מהם,
// ואז `form?.emailTaken` בעמוד לא היה קיים בטיפוס.
const bad = (status: number, error: string, emailTaken = false) => fail(status, { error, emailTaken });

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const name = ((form.get('name') as string) ?? '').trim();
		const email = ((form.get('email') as string) ?? '').trim().toLowerCase();
		const password = (form.get('password') as string) ?? '';

		// כל מה שחסר — בבת אחת, ועם מה לעשות
		const missing = [!email && 'אימייל', !password && 'סיסמה'].filter(Boolean);
		if (missing.length) return bad(400, `חסר למלא: ${missing.join(' · ')}`);
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
			return bad(400, 'כתובת האימייל לא נראית תקינה — כך נראית כתובת תקינה: name@example.com');
		if (password.length < 6) return bad(400, 'הסיסמה קצרה מדי — צריך לפחות 6 תווים');

		// username ב-Strapi: לפחות 3 תווים וייחודי. שם קצר ("דן") או שם שכבר קיים (שני "יוסי כהן")
		// הפילו את ההרשמה והוצגו בטעות כ"האימייל כבר קיים". מנסים כמה שמות לפני שמאשימים את האימייל.
		const local = email.split('@')[0];
		const candidates = [
			...new Set(
				[name.length >= 3 ? name : '', local.length >= 3 ? local : '', `${local.slice(0, 20) || 'user'}_${Math.random().toString(36).slice(2, 6)}`]
					.filter(Boolean)
					.map((u) => u.slice(0, 60))
			)
		];

		let failure: RegisterFailure | null = null;
		for (const username of candidates) {
			failure = await tryRegister(username, email, password);
			if (!failure) return { success: true }; // הלקוח יבצע signIn('credentials') עם אותם פרטים
			if (failure.kind !== 'taken') break; // רק "תפוס" שווה ניסיון עם שם אחר
		}
		if (!failure) return { success: true };

		// נרשם/ה כבר באותו אימייל? אם הסיסמה זהה (שליחה כפולה, או הרשמה שנקטעה אחרי שהחשבון נוצר)
		// פשוט מכניסים — אחרת אומרים בבירור שהאימייל רשום ומה עושים.
		if (failure.kind === 'taken') {
			try {
				await strapiLogin(email, password);
				return { success: true };
			} catch {
				// סיסמה אחרת — חשבון קיים של מישהו שצריך להתחבר
			}
		}

		// סיכום מה נשלח, בלי תוכן אישי: מה Strapi ענה ואורכי השדות
		console.error(
			'[register] failed',
			JSON.stringify({
				kind: failure.kind,
				status: failure.status,
				strapi: failure.detail,
				tried: candidates.length,
				nameLen: name.length,
				emailLen: email.length,
				passLen: password.length
			})
		);
		switch (failure.kind) {
			case 'taken':
				return bad(409, 'האימייל הזה כבר רשום אצלנו.', true);
			case 'email':
				return bad(400, 'כתובת האימייל לא התקבלה — בדקו שהיא מלאה, למשל name@example.com');
			case 'password':
				return bad(400, 'הסיסמה לא התקבלה — צריך לפחות 6 תווים.');
			case 'service':
				return bad(503, 'שרת ההרשמה לא זמין כרגע. מה שמילאתם נשמר — נסו שוב בעוד רגע.');
			default:
				return bad(400, 'ההרשמה לא הושלמה — בדקו את הפרטים ונסו שוב. אם נרשמתם בעבר, התחברו.', true);
		}
	}
};
