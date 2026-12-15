// ============================================================
// viewAs.ts — "צפה כ…" למנהלים: רואים את האתר *בדיוק* כמו גולש מחובר רגיל או כמו אורח.
// החוזה (זהה בכל אתרי הרשת): ~/.claude/patterns/view-as.md
//
// אין כאן מסכות, אין קוד מיוחד בדפים, ואין צפייה בשם אדם מסוים. hooks.server.ts מחליף את הסשן עצמו:
//   'member' — הסשן הוא של החשבון המשותף "גולש לדוגמה" (viewas-member@gofreeil.com): חשבון אמיתי
//              בלי תפקידים ובלי תוכן, כך שכל דף, API ובדיקת הרשאה רואים חבר/ה רגיל/ה ולא את המנהל/ת.
//   'guest'  — אין סשן בכלל (כמו מבקר שלא התחבר).
// הצפייה לקריאה בלבד: כל בקשת שינוי נחסמת ב-hook עם הסבר, וכל כתיבה ל-Strapi באותה בקשה
// נעצרת ב-strapiClient (רשת ביטחון). הבחירה: הפס הצף ViewAsUser.svelte → /api/view-as;
// האימות והסשן: viewAsAuth.ts.
// הקובץ בלי תלויות בשרת, כדי ש-strapiClient יוכל לייבא אותו בלי מעגל.
// ============================================================

import type { Cookies } from '@sveltejs/kit';
import { getRequestEvent } from '$app/server';

export const VIEW_AS_COOKIE = 'view_as';
/** עוגייה קריאה בדפדפן (לא httpOnly): צפייה פעילה — 'member' או 'guest' */
export const VIEW_AS_ON_COOKIE = 'view_as_on';
/** עוגיות הגרסאות הקודמות (מסכת "משתמש רגיל" / "אדמין" / "אורח") — נמחקות כשנראות */
export const LEGACY_VIEW_COOKIES = ['view_as_user', 'view_as_mm', 'super_view_role', 'role_sim_active'] as const;
export const VIEW_AS_MAX_AGE = 60 * 60 * 12;

export type ViewAsMode = 'member' | 'guest';

/** ערך העוגייה → המצב (null = התצוגה האמיתית / ערך לא מוכר, למשל 'u:<id>' של הגרסה הקודמת) */
export function parseViewAs(value: string | undefined | null): ViewAsMode | null {
    return value === 'member' || value === 'guest' ? value : null;
}

/** קובע/מוחק את שתי העוגיות יחד (null = חזרה לתצוגה האמיתית) */
export function setViewAs(cookies: Cookies, mode: ViewAsMode | null, secure = true): void {
    if (!mode) {
        cookies.delete(VIEW_AS_COOKIE, { path: '/' });
        cookies.delete(VIEW_AS_ON_COOKIE, { path: '/' });
        return;
    }
    const base = { path: '/', sameSite: 'lax' as const, secure, maxAge: VIEW_AS_MAX_AGE };
    cookies.set(VIEW_AS_COOKIE, mode, { ...base, httpOnly: true });
    cookies.set(VIEW_AS_ON_COOKIE, mode, { ...base, httpOnly: false });
}

/** האם הבקשה הנוכחית בצפייה (גולש מחובר או אורח) — לקריאה בלבד */
export function isViewing(): boolean {
    try {
        return !!getRequestEvent().locals.viewAs;
    } catch {
        return false; // מחוץ לבקשה (cron / build)
    }
}
