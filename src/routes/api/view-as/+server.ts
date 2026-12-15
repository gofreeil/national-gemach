import { json } from '@sveltejs/kit';
import { setViewAs } from '$lib/server/viewAs';
import { GUEST_LABEL, MEMBER_LABEL, mayViewAs, viewAsMember } from '$lib/server/viewAsAuth';
import type { RequestHandler } from './$types';

// "צפה כ…" (ViewAsUser.svelte ותפריט הפרופיל) — ראו viewAs.ts. החוזה: ~/.claude/patterns/view-as.md
// כאן תמיד לפי הסשן האמיתי (locals.realAuth), גם בזמן צפייה.

const realSession = async (locals: App.Locals) => {
    try {
        return await (locals.realAuth ?? locals.auth)();
    } catch {
        return null;
    }
};

/** המצב: האם מותר לצפות (לפי הסשן האמיתי), ומה מוצג עכשיו */
export const GET: RequestHandler = async ({ locals, setHeaders }) => {
    setHeaders({ 'cache-control': 'private, no-store' });
    const admin = await mayViewAs(await realSession(locals)).catch(() => false);
    const v = locals.viewAs;
    return json({
        success: true,
        admin,
        viewAs: v ? { mode: v.mode, name: v.mode === 'member' ? MEMBER_LABEL : GUEST_LABEL } : null,
    });
};

/** { mode: 'member' | 'guest' } — צפייה (למנהלים, נבדק שוב בכל בקשה ב-hooks.server.ts) · { mode: 'real' } — חזרה */
export const POST: RequestHandler = async ({ locals, request, cookies, url }) => {
    let body: { mode?: unknown } = {};
    try { body = await request.json(); } catch { /* גוף ריק */ }
    const mode = String(body?.mode ?? '');

    if (mode === 'real') {
        setViewAs(cookies, null);
        return json({ success: true });
    }
    if (mode !== 'member' && mode !== 'guest') {
        return json({ success: false, message: 'בחירה לא מוכרת — רעננו את הדף ונסו שוב' }, { status: 400 });
    }
    const real = await realSession(locals);
    if (!real?.user) return json({ success: false, message: 'צריך להתחבר לחשבון הניהול שלך כדי לצפות' }, { status: 401 });
    if (!(await mayViewAs(real).catch(() => false))) {
        return json({ success: false, message: 'הצפייה כגולש מחובר או כאורח פתוחה למנהלי האתר בלבד' }, { status: 403 });
    }
    if (mode === 'member' && !(await viewAsMember())) {
        setViewAs(cookies, null);
        return json(
            {
                success: false,
                message: 'החשבון "גולש לדוגמה" (viewas-member@gofreeil.com) לא נמצא במאגר, ולכן אי אפשר לצפות כגולש מחובר כרגע. אפשר לצפות כאורח בינתיים, או לנסות שוב בעוד כמה דקות',
            },
            { status: 503 },
        );
    }
    setViewAs(cookies, mode, url.protocol === 'https:');
    return json({ success: true });
};
