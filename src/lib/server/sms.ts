// ============================================================
// sms.ts — שליחת SMS (קודי אימות בעלות)
//
// שני ספקים נתמכים, לפי מה שמוגדר ב-env (Vercel):
//
// 1. SMSGate (חינמי) — אפליקציית קוד-פתוח על טלפון אנדרואיד עם SIM ישראלי:
//    ההודעות יוצאות מהטלפון עצמו (חבילה ישראלית = SMS ללא הגבלה), והשרת
//    שלנו מדבר עם שרת-הענן הציבורי החינמי של הפרויקט (sms-gate.app).
//      SMSGATE_LOGIN / SMSGATE_PASSWORD  (מתקבלים באפליקציה במצב Cloud)
//
// 2. Traccar SMS Gateway (חינמי, מחנות Play) — אותו רעיון: אפליקציה על
//    טלפון אנדרואיד, וההודעות עוברות דרך שרת-הענן החינמי של Traccar.
//      TRACCAR_SMS_TOKEN  (ה-token ממסך Cloud API באפליקציה)
//
// 3. Twilio (בתשלום) — נפילה-אחורה מסחרית:
//      TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM
//
// כשאף ספק לא מוגדר smsEnabled() מחזיר false — והמסכים שנשענים על
// קוד-לטלפון נופלים חזרה לזרימת תביעת-הבעלות עם אישור אדמין.
// ============================================================

import { env } from '$env/dynamic/private';
import { strapiPost } from './strapiClient';

function smsgateConfigured(): boolean {
    return !!(env.SMSGATE_LOGIN && env.SMSGATE_PASSWORD);
}

function traccarConfigured(): boolean {
    return !!env.TRACCAR_SMS_TOKEN;
}

function twilioConfigured(): boolean {
    return !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM);
}

export function smsEnabled(): boolean {
    return smsgateConfigured() || traccarConfigured() || twilioConfigured();
}

/** מספר ישראלי (מקומי או ‎972‎) → E.164. רק ניידים — SMS לא מגיע לקו נייח.
 *  null = המספר לא נראה כמו נייד ישראלי תקין. */
export function toMobileE164(phone: string): string | null {
    let d = (phone ?? '').replace(/\D/g, '');
    if (d.startsWith('972')) d = '0' + d.slice(3);
    if (!/^05\d{8}$/.test(d)) return null;
    return '+972' + d.slice(1);
}

async function sendViaSmsgate(to: string, body: string): Promise<void> {
    const auth = Buffer.from(`${env.SMSGATE_LOGIN}:${env.SMSGATE_PASSWORD}`).toString('base64');
    const res = await fetch('https://api.sms-gate.app/3rdparty/v1/messages', {
        method: 'POST',
        headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ textMessage: { text: body }, phoneNumbers: [to] }),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`sendSms: SMSGate ${res.status} — ${text.slice(0, 300)}`);
    }
}

async function sendViaTraccar(to: string, body: string): Promise<void> {
    const res = await fetch('https://www.traccar.org/sms/', {
        method: 'POST',
        headers: {
            Authorization: env.TRACCAR_SMS_TOKEN as string,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ to, message: body }),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`sendSms: Traccar ${res.status} — ${text.slice(0, 300)}`);
    }
}

async function sendViaTwilio(to: string, body: string): Promise<void> {
    const sid = env.TWILIO_ACCOUNT_SID as string;
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
            Authorization: 'Basic ' + Buffer.from(`${sid}:${env.TWILIO_AUTH_TOKEN}`).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: to, From: env.TWILIO_FROM as string, Body: body }),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`sendSms: Twilio ${res.status} — ${text.slice(0, 300)}`);
    }
}

/** שולח SMS בודד. זורק בכשל — הקוראים מציגים שגיאה ולא מסמנים "נשלח". */
export async function sendSms(to: string, body: string): Promise<void> {
    if (smsgateConfigured()) return sendViaSmsgate(to, body);
    if (traccarConfigured()) return sendViaTraccar(to, body);
    if (twilioConfigured()) return sendViaTwilio(to, body);
    throw new Error('sendSms: אף ספק SMS אינו מוגדר (SMSGATE_* / TRACCAR_SMS_TOKEN / TWILIO_*)');
}

/** מי שכיבה "התראות ו-SMS" בפרופיל */
export class NoticeOffError extends Error {}

/**
 * הודעה יזומה (לא קוד אימות), דרך השרת המשותף: מי שכיבה את המתג בפרופיל לא מקבל,
 * ומי שיש לו אפליקציה מקבל התראה במקום SMS (community-backend/src/utils/phoneNotice.ts).
 */
export async function sendNotice(to: string, body: string): Promise<void> {
    const res = await strapiPost<{ results?: { ok: boolean; error?: string }[] }>('/api/admin/sms/send', { message: body, recipients: [{ phone: to }] });
    const r = res.results?.[0];
    if (r?.ok) return;
    if (r?.error?.startsWith('כיבה')) throw new NoticeOffError(r.error);
    throw new Error(`sendNotice: ${r?.error ?? 'no result'}`);
}
