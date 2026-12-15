// ============================================================
// viewAsPeople.ts — את מי אפשר לבחור ב"התחבר כ…" (ViewAsUser.svelte → /api/view-as).
// שלוש רשימות: מנהלי האתר, בעלי גמ"חים, וחיפוש משתמש/ת (בלי חיפוש — מי שהוסיפו
// גמ"ח לאחרונה). הרשאת הצפייה עצמה נבדקת ב-viewAsAuth.ts בכל בקשה.
// ============================================================

import { envAdminIdentifiers } from './admin';
import { detectType, getAdmins, phoneTail, type AdminRole } from './adminStore';
import { strapiGetAll } from './strapiClient';
import { displayName, findNetworkUsers, type NetworkUser } from './viewAsAuth';

export interface ViewAsPerson {
    id: string;
    name: string;
    /** שורת זיהוי קטנה: תפקיד / גמ"ח / עיר / אימייל */
    sub: string;
}

/** מי שברשימה, יחד עם החשבון שלפיו /api/view-as בודק אם מותר לצפות בשמו */
export type ViewAsEntry = { person: ViewAsPerson; user: NetworkUser };

// קטגוריית הגמ"חים באוסף ה-items המשותף (זהה ל-CATEGORY ב-db.ts)
const GEMACH_CATEGORY = 'gemachim';
const ROLE_LABEL: Record<AdminRole, string> = { super_admin: 'סופר-אדמין', admin: 'מנהל/ת' };

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const entry = (u: NetworkUser, sub = ''): ViewAsEntry => ({
    user: u,
    person: { id: String(u.id), name: displayName(u), sub: sub || u.city || u.email || '' },
});
const byName = (a: ViewAsEntry, b: ViewAsEntry) => a.person.name.localeCompare(b.person.name, 'he');

/** חשבון לפי מזהה מנהל (אימייל / טלפון / שם משתמש) */
async function userByIdentifier(raw: string): Promise<NetworkUser | undefined> {
    const v = raw.trim();
    const type = detectType(v);
    const filter: Record<string, string> =
        type === 'email' ? { 'filters[email][$eqi]': v }
        : type === 'phone' ? { 'filters[phone][$contains]': phoneTail(v) }
        : { 'filters[username][$eqi]': v };
    return (await findNetworkUsers({ ...filter, limit: '1' }).catch(() => []))[0];
}

/** מנהלי האתר: משתני הסביבה + רשימת האדמינים בפאנל */
export async function listAdmins(): Promise<ViewAsEntry[]> {
    const ids = [
        ...envAdminIdentifiers(),
        ...(await getAdmins()).map((a) => ({ raw: a.identifier, role: a.role })),
    ];
    const found = await Promise.all(ids.map(async (a) => ({ role: a.role, user: await userByIdentifier(a.raw) })));
    const best = new Map<number, { role: AdminRole; user: NetworkUser }>();
    for (const f of found) {
        if (!f.user || f.user.blocked) continue;
        const prev = best.get(f.user.id);
        if (!prev || (prev.role === 'admin' && f.role === 'super_admin')) best.set(f.user.id, { role: f.role, user: f.user });
    }
    return [...best.values()].map((b) => entry(b.user, ROLE_LABEL[b.role])).sort(byName);
}

/** user_id על כרטיס → איך מוצאים את החשבון (מספר / אימייל). sheet: = ייבוא, בלי בעלים */
function ownerKey(userId: string): { id?: string; email?: string } | null {
    const v = userId.trim();
    if (!v || v.startsWith('sheet:')) return null;
    const bare = v.replace(/^(?:credentials|google|facebook)_/, '');
    if (bare.includes('@')) return { email: norm(bare) };
    if (/^\d+$/.test(bare)) return { id: bare };
    return null;
}

/** חשבונות לפי מזהים מספריים ואימיילים, בקבוצות */
async function usersByKeys(keys: { id?: string; email?: string }[]): Promise<{ byId: Map<string, NetworkUser>; byEmail: Map<string, NetworkUser> }> {
    const ids = [...new Set(keys.map((k) => k.id).filter((x): x is string => !!x))];
    const emails = [...new Set(keys.map((k) => k.email).filter((x): x is string => !!x))];
    const byId = new Map<string, NetworkUser>();
    const byEmail = new Map<string, NetworkUser>();
    const batch = async (field: 'id' | 'email', list: string[]) => {
        for (let i = 0; i < list.length; i += 50) {
            const params: Record<string, string> = { limit: '100' };
            list.slice(i, i + 50).forEach((v, j) => (params[`filters[${field}][$in][${j}]`] = v));
            for (const u of await findNetworkUsers(params)) {
                byId.set(String(u.id), u);
                if (u.email) byEmail.set(norm(u.email), u);
            }
        }
    };
    await Promise.all([batch('id', ids), batch('email', emails)]);
    return { byId, byEmail };
}

/** בעלי הגמ"חים, החדש ראשון: החשבון, שמות הגמ"חים שלו */
async function gemachOwners(): Promise<{ user: NetworkUser; gemachim: string[] }[]> {
    const items = await strapiGetAll<{ label: string | null; user_id: string | null }>('/api/items', {
        'filters[category][$eq]': GEMACH_CATEGORY,
        'filters[user_id][$notNull]': 'true',
        'fields[0]': 'label',
        'fields[1]': 'user_id',
        sort: 'createdAt:desc',
    });
    const rows = items
        .map((it) => ({ label: (it.label ?? '').trim(), key: ownerKey(it.user_id ?? '') }))
        .filter((r): r is { label: string; key: { id?: string; email?: string } } => !!r.key);
    const { byId, byEmail } = await usersByKeys(rows.map((r) => r.key));
    const owners = new Map<number, { user: NetworkUser; gemachim: string[] }>();
    for (const r of rows) {
        const u = r.key.id ? byId.get(r.key.id) : byEmail.get(r.key.email ?? '');
        if (!u || u.blocked) continue;
        const o = owners.get(u.id) ?? { user: u, gemachim: [] };
        if (r.label) o.gemachim.push(r.label);
        owners.set(u.id, o);
    }
    return [...owners.values()];
}

const gemachSub = (names: string[]) => `🤝 ${names[0] ?? 'גמ"ח'}${names.length > 1 ? ` ועוד ${names.length - 1}` : ''}`;

/** מי שיש לו/ה גמ"ח באתר — רואים את "הגמ"חים שלי" ואת העריכה כמו שהם/ן רואים */
export async function listOwners(): Promise<ViewAsEntry[]> {
    return (await gemachOwners()).map((o) => entry(o.user, gemachSub(o.gemachim))).sort(byName);
}

/**
 * חיפוש משתמש/ת לפי שם משתמש, כינוי, אימייל או טלפון. בלי חיפוש — מי שהוסיפו גמ"ח לאחרונה
 * (הדרך המהירה לראות את האתר כמו משתמש/ת פעיל/ה).
 */
export async function searchPeople(q: string, limit = 20): Promise<ViewAsEntry[]> {
    const term = q.trim();
    if (term.length < 2) {
        return (await gemachOwners()).slice(0, limit).map((o) => entry(o.user, gemachSub(o.gemachim)));
    }
    const params: Record<string, string> = {
        'filters[$or][0][username][$containsi]': term,
        'filters[$or][1][nickname][$containsi]': term,
        'filters[$or][2][email][$containsi]': term,
        'filters[$or][3][phone][$contains]': term,
        sort: 'id:desc',
        limit: String(limit),
    };
    const digits = term.replace(/\D/g, '');
    if (digits.length >= 4 && digits !== term) params['filters[$or][4][phone][$contains]'] = digits;
    return (await findNetworkUsers(params)).filter((u) => !u.blocked).map((u) => entry(u));
}
