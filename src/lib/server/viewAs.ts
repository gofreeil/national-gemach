// ============================================================
// viewAs — "כניסה כמשתמש רגיל" למנהלים (כמו באתר יוצאים לחירות)
//
// מנהל/ת שמדליק/ה את המתג (ViewAsUser.svelte) מקבל/ת עוגייה view_as_user=1,
// וכל בדיקות ההרשאה בצד השרת מתייחסות אליו/ה כמשתמש רגיל עד שיכבה אותה.
// העוגייה רק *מורידה* הרשאות, ולכן אין צורך לאמת מי קבע אותה.
// ============================================================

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
