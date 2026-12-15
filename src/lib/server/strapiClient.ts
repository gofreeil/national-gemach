// ============================================================
// Strapi 5 HTTP Client - national-gemach
// משותף עם אתר "קהילה בשכונה" - אותו STRAPI_URL + STRAPI_TOKEN
// ============================================================

import { env } from '$env/dynamic/private';
import { isViewingAsOther } from './viewAs';

// כתובת ה-Strapi המשותף — מקובעת לדומיין החי, זהה ל-strapiAuth ולכל מערכת gofreeil.
// למה לא env.STRAPI_URL: משתנה-הסביבה בפריסה נותר מיושן (דומיין Railway ישן שהוחלף),
// הצביע לשרת מת והחזיר 404 "Application not found" בכל כתיבה (הוספת גמ"ח/אדמין) —
// בעוד ההתחברות עבדה כי הדומיין ב-strapiAuth קשיח. הקיבוע מבטיח שהפריטים והאימות
// פונים לאותו שרת חי, בלי תלות בהגדרת env שעלולה להישאר תקועה על ערך ישן.
const STRAPI_URL   = 'https://api.gofreeil.com';
const STRAPI_TOKEN = env.STRAPI_TOKEN ?? '';

const RETRY_ATTEMPTS = 3;
const RETRY_DELAY_MS = 800;

export class StrapiContentTypeError extends Error {
    constructor(path: string, status: number) {
        super(`[Strapi] Content type not registered: ${path} (${status})`);
        this.name = 'StrapiContentTypeError';
    }
}

function getHeaders(): HeadersInit {
    return {
        'Content-Type': 'application/json',
        ...(STRAPI_TOKEN ? { Authorization: `Bearer ${STRAPI_TOKEN}` } : {}),
    };
}

function isRetryable(status: number): boolean {
    return status === 503 || status === 502 || status === 504 || status === 429;
}

function isContentTypeError(status: number, text: string): boolean {
    return status === 404 && (
        text.includes('Route not found') ||
        text.includes('Not Found') ||
        text.includes('url not found')
    );
}

const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function strapiGet<T = unknown>(
    path: string,
    params?: Record<string, string>,
): Promise<T> {
    const url = new URL(STRAPI_URL + path);
    if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

    let lastError: Error | undefined;
    for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt++) {
        try {
            const res = await fetch(url.toString(), { headers: getHeaders() });
            if (res.ok) return res.json() as Promise<T>;

            const text = await res.text();
            if (isContentTypeError(res.status, text)) {
                throw new StrapiContentTypeError(path, res.status);
            }
            if (!isRetryable(res.status)) {
                throw new Error(`[Strapi] GET ${path} → ${res.status}: ${text}`);
            }
            lastError = new Error(`[Strapi] GET ${path} → ${res.status}: ${text}`);
        } catch (e) {
            if (e instanceof StrapiContentTypeError) throw e;
            const err = e instanceof Error ? e : new Error(String(e));
            const isHttp = err.message.startsWith('[Strapi] GET') && !err.message.includes('fetch failed');
            if (isHttp) throw err;
            lastError = err;
        }
        if (attempt < RETRY_ATTEMPTS) {
            console.warn(`[Strapi] GET ${path} - retry ${attempt}/${RETRY_ATTEMPTS - 1}`);
            await delay(RETRY_DELAY_MS * attempt);
        }
    }
    throw lastError!;
}

// גודל עמוד לשליפות "הכל". תואם ל-maxLimit של השרת (community-backend/config/api.ts),
// כלומר מספר הבקשות המינימלי האפשרי.
const ALL_PAGE_SIZE = 1000;
// גבול-בטיחות נגד לולאה אינסופית אם השרת מתעלם מ-start (5M רשומות — הרבה מעבר לכל צורך).
const ALL_MAX_PAGES = 5000;

/**
 * שולף את *כל* התוצאות מ-Strapi ללא שום תקרה, ע"י מעבר עמוד-אחר-עמוד.
 *
 * למה: Strapi חוסם כל שאילתה בודדת ב-maxLimit (1000). כלומר בקשה עם
 * limit=2000/5000 לא נכשלת — היא פשוט **נחתכת בשקט** ל-1000, וכל מה שמעבר
 * נעלם בלי שגיאה. כאן אנחנו מדפדפים עם start/limit עד שנגמרות התוצאות,
 * כך שהמאגר יכול לגדול ללא הגבלה (מיליון פריטים ומעלה).
 */
export async function strapiGetAll<T = unknown>(
    path: string,
    params: Record<string, string> = {},
): Promise<T[]> {
    const out: T[] = [];
    for (let page = 0; page < ALL_MAX_PAGES; page++) {
        const res = await strapiGet<{ data: T[] }>(path, {
            ...params,
            'pagination[start]': String(page * ALL_PAGE_SIZE),
            'pagination[limit]': String(ALL_PAGE_SIZE),
        });
        const batch = res.data ?? [];
        out.push(...batch);
        // עמוד חלקי = הגענו לסוף
        if (batch.length < ALL_PAGE_SIZE) return out;
    }
    console.warn(`[Strapi] strapiGetAll ${path} hit the ${ALL_MAX_PAGES}-page safety bound`);
    return out;
}

// ---- כתיבות: ניסיון חוזר אחד על 5xx + סיכום "מה נשלח" ביומן ----
// למה: ערך שעובר את 255 התווים של עמודת string (או תקלה רגעית במאגר) מחזיר 500 גנרי,
// והפריט כולו לא נשמר — וביומן לא היה אפשר לדעת מה נשלח. עכשיו כל כשל כתיבה נרשם עם
// הסטטוס, גוף התשובה וסיכום הגוף (אורכי שדות בלבד, בלי תוכן אישי), ו-5xx מקבל ניסיון
// חוזר אחד אחרי 1.5 שניות. 4xx לא מנסים שוב (הבקשה עצמה לא תקינה).
const WRITE_RETRY_DELAY_MS = 1500;
// שדות עם ערכים קבועים/טכניים (לא אישיים) — מותר להדפיס אותם ביומן כמו שהם
const LOGGABLE_VALUES = new Set(['category', 'status1', 'status', 'color', 'type', 'kind']);

function summarizeValue(key: string, v: unknown, depth: number): unknown {
    if (v == null) return v;
    if (typeof v === 'string') return LOGGABLE_VALUES.has(key) && v.length <= 40 ? v : v.length;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return /lat|lng|lon/i.test(key) ? '#' : v;
    if (Array.isArray(v)) {
        const chars = v.reduce<number>(
            (n, x) => n + (typeof x === 'string' ? x.length : (JSON.stringify(x)?.length ?? 0)),
            0,
        );
        return `${v.length} items / ${chars} chars`;
    }
    if (typeof v === 'object') {
        if (depth >= 2) return `{${Object.keys(v).length} keys}`;
        return Object.fromEntries(
            Object.entries(v).map(([k, x]) => [k, summarizeValue(k, x, depth + 1)]),
        );
    }
    return typeof v;
}

/** סיכום גוף כתיבה בטוח ליומן: גודל כולל, מפתחות ואורכי שדות — לא תוכן. */
export function summarizePayload(body: unknown): string {
    try {
        const total = JSON.stringify(body)?.length ?? 0;
        const data = body && typeof body === 'object' && 'data' in body ? (body as { data: unknown }).data : body;
        return JSON.stringify({ bytes: total, fields: summarizeValue('', data, 0) });
    } catch {
        return '(unserializable)';
    }
}

/** "התחבר כ…" (viewAs.ts) — צפייה בשם אדם אחר לקריאה בלבד: שום כתיבה לא יוצאת בשמו/ה */
export class ViewAsReadOnlyError extends Error {
    constructor(method: string, path: string) {
        super(`[view-as] read-only: ${method} ${path} not sent`);
    }
}

function blockWhileViewing(method: string, path: string): void {
    if (!isViewingAsOther()) return;
    console.info(`[view-as] read-only: skipped ${method} ${path}`);
    throw new ViewAsReadOnlyError(method, path);
}

async function strapiWrite<T>(method: 'POST' | 'PUT', path: string, body: unknown): Promise<T> {
    blockWhileViewing(method, path);
    const payload = JSON.stringify(body);
    for (let attempt = 1; ; attempt++) {
        let res: Response;
        try {
            res = await fetch(STRAPI_URL + path, { method, headers: getHeaders(), body: payload });
        } catch (e) {
            console.error(`[Strapi] ${method} ${path} → network error: ${e instanceof Error ? e.message : e} | sent: ${summarizePayload(body)}`);
            throw e;
        }
        if (res.ok) return res.json() as Promise<T>;

        const text = await res.text();
        if (isContentTypeError(res.status, text)) throw new StrapiContentTypeError(path, res.status);
        const willRetry = res.status >= 500 && attempt === 1;
        console.error(
            `[Strapi] ${method} ${path} → ${res.status}${willRetry ? ' (retrying once)' : ''}: ${text.slice(0, 500)} | sent: ${summarizePayload(body)}`,
        );
        if (willRetry) {
            await delay(WRITE_RETRY_DELAY_MS);
            continue;
        }
        throw new Error(`[Strapi] ${method} ${path} → ${res.status}: ${text}`);
    }
}

export function strapiPost<T = unknown>(path: string, body: unknown): Promise<T> {
    return strapiWrite<T>('POST', path, body);
}

export function strapiPut<T = unknown>(path: string, body: unknown): Promise<T> {
    return strapiWrite<T>('PUT', path, body);
}

export async function strapiDelete<T = unknown>(path: string): Promise<T> {
    blockWhileViewing('DELETE', path);
    const res = await fetch(STRAPI_URL + path, {
        method:  'DELETE',
        headers: getHeaders(),
    });
    if (!res.ok) {
        const text = await res.text();
        if (isContentTypeError(res.status, text)) throw new StrapiContentTypeError(path, res.status);
        throw new Error(`[Strapi] DELETE ${path} → ${res.status}: ${text}`);
    }
    // Strapi returns the deleted entity; some configs return 204 with empty body
    const text = await res.text();
    return (text ? JSON.parse(text) : {}) as T;
}

/**
 * הסיבה שפעולה מול Strapi נכשלה, בעברית קצרה - להודעת השגיאה שהמנהל רואה,
 * במקום "נסו שוב" שלא אומר כלום. מפענח את הודעות השגיאה של הקובץ הזה.
 */
export function failReason(err: unknown): string {
    if (err instanceof StrapiContentTypeError) return 'האוסף לא קיים בשרת';
    if (!(err instanceof Error)) return String(err);
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return 'השרת לא הגיב בזמן';
    if (err.message.includes('fetch failed')) return 'אין חיבור לשרת';
    const m = err.message.match(/^\[Strapi\] [A-Z]+ \S+ → (\d{3})(?::\s*([\s\S]*))?$/);
    if (!m) return err.message.slice(0, 160);
    const status = Number(m[1]);
    let detail = (m[2] ?? '').trim();
    try {
        detail = String(JSON.parse(detail)?.error?.message ?? detail);
    } catch {
        // גוף שאינו JSON - נשאר כטקסט
    }
    const d = detail ? ` (${detail.slice(0, 160)})` : '';
    if (status === 401) return 'החיבור פג — התנתקו והתחברו מחדש';
    if (status === 403) return `השרת דחה — אין הרשאה${d}`;
    if (status === 404) return 'הרשומה לא נמצאה בשרת';
    if (status === 413) return 'הנתונים גדולים מדי לשרת';
    return `שגיאת שרת ${status}${d}`;
}
