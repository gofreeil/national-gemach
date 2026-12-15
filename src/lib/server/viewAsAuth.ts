// ============================================================
// viewAsAuth.ts — מי רשאי/ת "צפה כ…", והסשן של "גולש מחובר" (ראו viewAs.ts).
//
// בכל בקשה בודקים מחדש, לפי הסשן האמיתי (העוגייה לבדה לא נותנת כלום), עם בדיקת התפקיד
// של האתר עצמו (admin.ts: בעל/ת האתר, משתני סביבה ורשימת האדמינים ב-Strapi).
// שני המצבים רק מורידים הרשאות, ואין צפייה בשם אדם מסוים.
//
// "גולש מחובר" = החשבון המשותף לכל הרשת "גולש לדוגמה" (viewas-member@gofreeil.com) ב-Strapi
// המשותף: חבר/ה רגיל/ה, בלי תפקידים ובלי תוכן, ואף אחד לא נכנס אליו. הסשן נבנה כמו שספק
// gofreeil-sso ב-src/auth.ts בונה אותו כשהחשבון הזה מתחבר (המזהה המספרי ברשת).
// האתר לא קורא נתונים עם ה-JWT האישי של המשתמש (רק /users/me לתמונה, והחשבון בלי תמונה),
// ולכן לא מונפק לו JWT.
// ============================================================

import type { Session } from '@auth/core/types';
import { isOwner, resolveRole } from './admin';
import { strapiGet } from './strapiClient';
import { bestStrapiName, friendlyName } from './strapiAuth';
import { avatarSrc } from './userAvatar';

/** החשבון המשותף לכל אתרי הרשת: חבר/ה רגיל/ה, בלי תפקידים ובלי תוכן. אף אחד לא נכנס אליו. */
export const VIEW_AS_MEMBER_EMAIL = 'viewas-member@gofreeil.com';
export const MEMBER_LABEL = 'גולש מחובר';
export const GUEST_LABEL = 'אורח';

const MEMBER_TTL_MS = 10 * 60 * 1000;

/** חשבון ברשת — מה שההתחברות (credentials / SSO) רואה */
interface NetworkUser {
    id: number;
    username: string;
    email: string | null;
    phone: string | null;
    avatar_url: string | null;
    blocked: boolean | null;
}

const FIELDS = ['username', 'email', 'phone', 'avatar_url', 'blocked'];

/** האם מי שמחובר/ת באמת רשאי/ת לצפות (בדיקה טרייה לפי הסשן האמיתי, admin.ts) */
export async function mayViewAs(real: Session | null): Promise<boolean> {
    const u = real?.user;
    if (!u) return false;
    const who = { email: u.email, name: u.name, phone: u.phone };
    if (isOwner(who)) return true;
    return (await resolveRole(who).catch(() => null)) !== null;
}

let memberCache: { at: number; user: NetworkUser } | null = null;
let memberLoading: Promise<NetworkUser | null> | null = null;

async function loadMember(): Promise<NetworkUser | null> {
    // לפי האימייל, עם טוקן השרת (לא לפי id קבוע). /api/users מדפדף ב-start/limit שטוחים
    const params: Record<string, string> = { 'filters[email][$eqi]': VIEW_AS_MEMBER_EMAIL, limit: '1' };
    FIELDS.forEach((f, i) => (params[`fields[${i}]`] = f));
    const res = await strapiGet<NetworkUser[] | { data?: NetworkUser[] }>('/api/users', params);
    const nu = (Array.isArray(res) ? res : (res.data ?? []))[0];
    if (!nu || nu.blocked) {
        console.warn(`[view-as] member account ${nu ? 'is blocked' : 'not found'}`);
        return null;
    }
    return nu;
}

/** "גולש לדוגמה" (במטמון כ-10 דקות) — או null אם לא נמצא / נחסם */
export async function viewAsMember(): Promise<NetworkUser | null> {
    if (memberCache && Date.now() - memberCache.at < MEMBER_TTL_MS) return memberCache.user;
    memberLoading ??= loadMember()
        .catch(() => null)
        .then((user) => {
            memberCache = user ? { at: Date.now(), user } : null;
            return user;
        })
        .finally(() => {
            memberLoading = null;
        });
    return memberLoading;
}

/** הסשן כפי ש-src/auth.ts (ספק gofreeil-sso) בונה אותו כשהחשבון עצמו מתחבר — בלי ה-JWT שלו */
export function memberSession(member: NetworkUser, expires: string): Session {
    const email = member.email ?? VIEW_AS_MEMBER_EMAIL;
    return {
        expires,
        user: {
            id: String(member.id),
            email,
            name: friendlyName(bestStrapiName({ username: member.username }), email),
            image: avatarSrc(member.avatar_url) || undefined,
            provider: 'gofreeil-sso',
            ...(member.phone ? { phone: member.phone } : {}),
        },
    } as Session;
}
