import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';
import { setViewAs } from '$lib/server/viewAs';
import { displayName, getNetworkUser, mayViewAs, viewAsRoleOf } from '$lib/server/viewAsAuth';
import { listAdmins, listOwners, searchPeople, type ViewAsEntry } from '$lib/server/viewAsPeople';

// "התחבר כ…" (ViewAsUser.svelte) — ראו viewAs.ts. החוזה: ~/.claude/patterns/view-as.md
// כאן תמיד לפי הסשן האמיתי (locals.realAuth), גם כשכבר צופים בשם מישהו אחר.

const realSession = async (locals: App.Locals) => {
    try {
        return await (locals.realAuth ?? locals.auth)();
    } catch {
        return null;
    }
};

const LISTS = [
    { key: 'admins', icon: '🛡️', label: 'התחבר כמנהל/ת' },
    {
        key: 'owners',
        icon: '🤝',
        label: 'התחבר כבעל/ת גמ"ח',
        tip: 'מי שיש לו/ה גמ"ח באתר — רואים את "הגמ"חים שלי", את מצב הכרטיס ואת כפתורי העריכה כמו שהם/ן רואים',
    },
    { key: 'users', icon: '👤', label: 'התחבר כמשתמש/ת', search: true },
];

/**
 * בלי list — המצב: מה מותר לפי הסשן האמיתי, ובשם מי צופים עכשיו.
 * ?list=admins | owners | users (&q=) — את מי אפשר לבחור. למנהלים בלבד.
 */
export const GET: RequestHandler = async ({ locals, url, setHeaders }) => {
    setHeaders({ 'cache-control': 'private, no-store' });
    const real = await realSession(locals);
    const role = await viewAsRoleOf(real);
    if (!url.searchParams.has('list')) {
        return json({
            success: true,
            admin: !!role,
            superAdmin: role === 'super_admin',
            guestOk: !!role,
            viewAs: locals.viewAs ? { guest: locals.viewAs.guest, name: locals.viewAs.name } : null,
            lists: role ? LISTS : [],
        });
    }
    if (!real || !role) {
        return json({ success: false, people: [], message: 'הצפייה בשם אחרים פתוחה למנהלי האתר בלבד' }, { status: 403 });
    }
    const list = url.searchParams.get('list');
    const q = (url.searchParams.get('q') ?? '').slice(0, 80);
    let entries: ViewAsEntry[] = [];
    try {
        entries = list === 'admins' ? await listAdmins() : list === 'owners' ? await listOwners() : await searchPeople(q);
    } catch (e) {
        console.warn('[view-as] list failed:', list, e instanceof Error ? e.message : e);
        return json({ success: false, people: [], message: 'הרשימה לא נטענה — נסו שוב בעוד רגע' }, { status: 503 });
    }
    // רק מי שמותר לצפות בשמו (לא את עצמי; מנהל/ת — לא סופר-אדמין ולא הבעלים)
    const allowed = await Promise.all(entries.map(async (e) => ((await mayViewAs(role, real, e.user)) ? e.person : null)));
    return json({ success: true, people: allowed.filter(Boolean) });
};

/**
 * { mode: 'real' } — חזרה לחשבון שלי · { mode: 'guest' } — אורח (רק מוריד הרשאות)
 * { mode: 'as', userId } — צפייה בשם אדם, למנהלים בלבד (נבדק שוב בכל בקשה ב-hooks.server.ts)
 */
export const POST: RequestHandler = async ({ locals, request, cookies, url }) => {
    let body: { mode?: unknown; userId?: unknown } = {};
    try { body = await request.json(); } catch { /* גוף ריק */ }
    const mode = String(body?.mode ?? '');
    const secure = url.protocol === 'https:';

    if (mode === 'real') {
        setViewAs(cookies, null);
        return json({ success: true });
    }
    if (mode === 'guest') {
        setViewAs(cookies, { guest: true }, secure);
        return json({ success: true });
    }
    if (mode === 'as') {
        const real = await realSession(locals);
        if (!real?.user) return json({ success: false, message: 'צריך להתחבר כדי לצפות בשם מישהו אחר' }, { status: 401 });
        const role = await viewAsRoleOf(real);
        if (!role) return json({ success: false, message: 'הצפייה בשם אחרים פתוחה למנהלי האתר בלבד' }, { status: 403 });
        const u = await getNetworkUser(String(body?.userId ?? '')).catch(() => undefined);
        if (!u) return json({ success: false, message: 'המשתמש/ת לא נמצא/ה — אולי החשבון נמחק. רעננו את הרשימה' }, { status: 404 });
        if (u.blocked) {
            return json({ success: false, message: 'החשבון הזה חסום ברשת ולא יכול להתחבר, ולכן אין מה לראות בשמו' }, { status: 403 });
        }
        if (!(await mayViewAs(role, real, u))) {
            return json({ success: false, message: 'אי אפשר לצפות בשם עצמך, ומנהל/ת לא יכול/ה לצפות בשם סופר-אדמין או הבעלים' }, { status: 403 });
        }
        setViewAs(cookies, { guest: false, id: String(u.id) }, secure);
        return json({ success: true, name: displayName(u) });
    }
    return json({ success: false, message: 'בחירה לא מוכרת — רעננו את הדף ונסו שוב' }, { status: 400 });
};
