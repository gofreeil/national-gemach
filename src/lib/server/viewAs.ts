// ============================================================
// viewAs.ts — "התחבר כ…" למנהלים: רואים את האתר *בדיוק* כמו אדם אחר.
// החוזה (זהה בכל אתרי הרשת): ~/.claude/patterns/view-as.md
//
// אין כאן מסכות ואין קוד מיוחד בדפים. hooks.server.ts מחליף את הסשן עצמו:
//   'guest'  — אין סשן בכלל (כמו מבקר שלא התחבר)
//   'u:<id>' — הסשן הוא של האדם הנבחר (זהותו, תפקידו, הגמ"חים והפרסומות שלו),
//              כך שכל דף, כל API וכל בדיקת הרשאה רואים אותו ולא את המנהל/ת.
// הצפייה בשם אדם אחר לקריאה בלבד: כל בקשת שינוי נחסמת ב-hook עם הסבר,
// וכל כתיבה ל-Strapi באותה בקשה נעצרת ב-strapiClient (רשת ביטחון).
// הבחירה: הפס הצף ViewAsUser.svelte → /api/view-as; ההרשאה: viewAsAuth.ts.
// הקובץ בלי תלויות בשרת, כדי ש-strapiClient יוכל לייבא אותו בלי מעגל.
// ============================================================

import type { Cookies } from '@sveltejs/kit';
import { getRequestEvent } from '$app/server';

export const VIEW_AS_COOKIE = 'view_as';
/** עוגייה קריאה בדפדפן (לא httpOnly): צפייה פעילה — 'guest' או 'u' */
export const VIEW_AS_ON_COOKIE = 'view_as_on';
/** עוגיית הגרסה הקודמת (מסכת "משתמש רגיל" / "אדמין" / "אורח") — נמחקת כשנראית */
export const LEGACY_VIEW_COOKIES = ['view_as_user'] as const;
export const VIEW_AS_MAX_AGE = 60 * 60 * 12;

export type ViewAsChoice = { guest: true } | { guest: false; id: string };

/** ערך העוגייה → הבחירה (null = התצוגה האמיתית / ערך לא מוכר) */
export function parseViewAs(value: string | undefined | null): ViewAsChoice | null {
    if (value === 'guest') return { guest: true };
    const id = value?.startsWith('u:') ? value.slice(2).trim() : '';
    return id ? { guest: false, id } : null;
}

/** קובע/מוחק את שתי העוגיות יחד (null = חזרה לתצוגה האמיתית) */
export function setViewAs(cookies: Cookies, choice: ViewAsChoice | null, secure = true): void {
    if (!choice) {
        cookies.delete(VIEW_AS_COOKIE, { path: '/' });
        cookies.delete(VIEW_AS_ON_COOKIE, { path: '/' });
        return;
    }
    const base = { path: '/', sameSite: 'lax' as const, secure, maxAge: VIEW_AS_MAX_AGE };
    cookies.set(VIEW_AS_COOKIE, choice.guest ? 'guest' : `u:${choice.id}`, { ...base, httpOnly: true });
    cookies.set(VIEW_AS_ON_COOKIE, choice.guest ? 'guest' : 'u', { ...base, httpOnly: false });
}

/** האם הבקשה הנוכחית בצפייה בשם אדם אחר (לא אורח) — לקריאה בלבד */
export function isViewingAsOther(): boolean {
    try {
        const v = getRequestEvent().locals.viewAs;
        return !!v && !v.guest;
    } catch {
        return false; // מחוץ לבקשה (cron / build)
    }
}
