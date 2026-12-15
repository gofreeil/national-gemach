// ============================================================
// viewAsAuth.ts — מי רשאי/ת "להתחבר כ…" ואת מי, והסשן שנבנה בשם האדם הנבחר (ראו viewAs.ts).
//
// בכל בקשה בודקים מחדש, לפי הסשן האמיתי (העוגייה לבדה לא נותנת כלום), עם בדיקת התפקיד
// של האתר עצמו (admin.ts: משתני סביבה + רשימת האדמינים ב-Strapi):
//   סופר-אדמין (או בעל האתר) — כל אדם חוץ מעצמו/ה;
//   מנהל/ת — כל אדם שאינו סופר-אדמין ואינו בעל האתר.
// האנשים הם חשבונות הרשת (users-permissions של ה-Strapi המשותף), כמו בהתחברות עצמה.
// ============================================================

import type { Session } from '@auth/core/types';
import { isOwner, resolveRole, type AdminRole } from './admin';
import { strapiGet } from './strapiClient';
import { bestStrapiName, friendlyName } from './strapiAuth';
import { avatarSrc } from './userAvatar';

export type ViewAsRole = AdminRole;

/** חשבון ברשת — מה שההתחברות (credentials / SSO) רואה */
export interface NetworkUser {
    id: number;
    username: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    nickname: string | null;
    avatar_url: string | null;
    blocked: boolean | null;
}

const FIELDS = ['username', 'email', 'phone', 'city', 'nickname', 'avatar_url', 'blocked'];

/** חשבונות ברשת לפי מסננים (טוקן השרת). /api/users מדפדף ב-start/limit שטוחים, לא pagination[...] */
export async function findNetworkUsers(params: Record<string, string>): Promise<NetworkUser[]> {
    const all: Record<string, string> = { ...params };
    FIELDS.forEach((f, i) => (all[`fields[${i}]`] = f));
    const res = await strapiGet<NetworkUser[] | { data?: NetworkUser[] }>('/api/users', all);
    return Array.isArray(res) ? res : (res.data ?? []);
}

/** החשבון במזהה המספרי שבסשן (session.user.id בכניסת credentials / SSO) */
export async function getNetworkUser(id: string): Promise<NetworkUser | undefined> {
    const key = String(id ?? '').trim();
    if (!/^\d+$/.test(key)) return undefined;
    return (await findNetworkUsers({ 'filters[id][$eq]': key, limit: '1' }))[0];
}

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const nameOf = (u: NetworkUser) => friendlyName(bestStrapiName({ username: u.username }), u.email);

/** התפקיד האמיתי של מי שמחובר/ת, אם הוא מתיר "התחבר כ…" (בדיקה טרייה, admin.ts) */
export async function viewAsRoleOf(real: Session | null): Promise<ViewAsRole | null> {
    const u = real?.user;
    if (!u) return null;
    const who = { email: u.email, name: u.name, phone: u.phone };
    if (isOwner(who)) return 'super_admin';
    return resolveRole(who).catch(() => null);
}

/** האם המחובר/ת (בתפקיד role) רשאי/ת לצפות בשם target */
export async function mayViewAs(role: ViewAsRole, real: Session, target: NetworkUser): Promise<boolean> {
    if (String(target.id) === String(real.user.id)) return false;
    const email = norm(real.user.email);
    if (email && norm(target.email) === email) return false;
    if (role === 'super_admin') return true;
    const who = { email: target.email, name: nameOf(target), phone: target.phone };
    if (isOwner(who)) return false;
    return (await resolveRole(who).catch(() => null)) !== 'super_admin';
}

/** האדם שבשמו צופים בבקשה הזאת, אחרי אימות — או null (ואז העוגייה נמחקת) */
export async function resolveViewAsTarget(real: Session | null, id: string): Promise<NetworkUser | null> {
    const role = await viewAsRoleOf(real);
    if (!role || !real) return null;
    const target = await getNetworkUser(id).catch(() => undefined);
    return target && !target.blocked && (await mayViewAs(role, real, target)) ? target : null;
}

/** הסשן כפי ש-src/auth.ts היה בונה אותו אילו האדם עצמו התחבר (בלי ה-JWT האישי שלו ל-Strapi) */
export function sessionFor(target: NetworkUser, expires: string): Session {
    return {
        expires,
        user: {
            id: String(target.id),
            email: target.email ?? '',
            name: nameOf(target),
            image: avatarSrc(target.avatar_url) || null,
            provider: 'credentials',
            ...(target.phone ? { phone: target.phone } : {}),
        },
    } as Session;
}

/** שם להצגה בפס הצפייה ובהודעת "לקריאה בלבד" */
export const displayName = (u: NetworkUser): string =>
    friendlyName(u.nickname || bestStrapiName({ username: u.username }), u.email) || 'משתמש/ת';
