// ============================================================
// viewAs — "כניסה כמשתמש רגיל" למנהלים (כמו באתר יוצאים לחירות)
//
// מנהל/ת שמדליק/ה את המתג (ViewAsUser.svelte) מקבל/ת עוגייה view_as_user=1,
// וכל בדיקות ההרשאה בצד השרת מתייחסות אליו/ה כמשתמש רגיל עד שיכבה אותה.
// העוגייה רק *מורידה* הרשאות, ולכן אין צורך לאמת מי קבע אותה.
// ============================================================

import type { Handle } from '@sveltejs/kit';
import { getRequestEvent } from '$app/server';

export const VIEW_AS_COOKIE = 'view_as_user';

/** האם הבקשה הנוכחית במצב "תצוגת משתמש רגיל" */
export function viewingAsUser(): boolean {
    try {
        return getRequestEvent().cookies.get(VIEW_AS_COOKIE) === '1';
    } catch {
        return false; // מחוץ לבקשה (cron / build)
    }
}

/** סופר-אדמין שבחר "התחבר כאדמין" */
export function viewingAsAdmin(): boolean {
    try {
        return getRequestEvent().cookies.get(VIEW_AS_COOKIE) === 'admin';
    } catch {
        return false;
    }
}

/** "הכנס כאורח": מדלגים על כל שרשרת הזיהוי, בלי לגעת באף עוגייה */
export function withGuestView(next: Handle): Handle {
    return (input) => {
        const { event, resolve } = input;
        if (event.cookies.get(VIEW_AS_COOKIE) !== 'guest' || /^\/(auth|api\/auth|logout|login)(\/|$)/.test(event.url.pathname)) {
            return next(input);
        }
        Object.assign(event.locals, { auth: async () => null, user: null });
        return resolve(event);
    };
}
