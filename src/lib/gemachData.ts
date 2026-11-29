import type { ImageFit } from '$lib/imageFit';

// ---------- דרכי תרומה ----------

export type DonateKind = 'bit' | 'paybox' | 'bank' | 'standing_order' | 'link' | 'other';

export interface DonateOption {
    kind: DonateKind;
    /** מספר טלפון (ביט/פייבוקס), כתובת https, או טקסט חופשי (פרטי חשבון) */
    value: string;
}

/** סוגי התרומה שהטופס מציע, עם התווית לכרטיס והרמז לשדה. */
export const DONATE_KINDS: { key: DonateKind; label: string; icon: string; placeholder: string; multiline: boolean }[] = [
    { key: 'bit',            label: 'ביט',           icon: '📱', placeholder: 'מספר הטלפון של ביט, לדוגמה 050-1234567', multiline: false },
    { key: 'paybox',         label: 'פייבוקס',       icon: '📱', placeholder: 'קישור לדף/קבוצת פייבוקס, או מספר טלפון', multiline: false },
    { key: 'bank',           label: 'העברה בנקאית',  icon: '🏦', placeholder: 'בנק, סניף, מספר חשבון, שם המוטב', multiline: true },
    { key: 'standing_order', label: 'הוראת קבע',     icon: '🔁', placeholder: 'איך מצטרפים — קישור לטופס, טלפון או פרטי חשבון', multiline: true },
    { key: 'link',           label: 'תרומה מקוונת',  icon: '🔗', placeholder: 'https://... (דף תרומות של העמותה, JGive, Charidy...)', multiline: false },
    { key: 'other',          label: 'אחר',           icon: '💝', placeholder: 'לדוגמה: מזומן במקום, צ\'ק לפקודת...', multiline: true },
];

export function donateKindDef(kind: string) {
    return DONATE_KINDS.find((k) => k.key === kind) ?? DONATE_KINDS[DONATE_KINDS.length - 1];
}

/** מנקה ערך גולמי (מ-Strapi או מטיוטה) לרשימת דרכי תרומה תקינה. סוג לא מוכר → 'אחר'. */
export function parseDonateOptions(raw: unknown): DonateOption[] {
    if (!Array.isArray(raw)) return [];
    const out: DonateOption[] = [];
    for (const r of raw) {
        if (!r || typeof r !== 'object') continue;
        const o = r as { kind?: unknown; value?: unknown };
        const value = typeof o.value === 'string' ? o.value.trim() : '';
        if (!value) continue;
        const kind = DONATE_KINDS.some((k) => k.key === o.kind) ? (o.kind as DonateKind) : 'other';
        out.push({ kind, value });
    }
    return out;
}

/** דיוק הפין במפה, מהמדויק לגס: pin = סומן ידנית/אושר ע"י הבעלים,
 *  address = בית, street = רחוב, neighborhood = שכונה, city = מרכז היישוב. */
export type GeoPrecision = 'pin' | 'address' | 'street' | 'neighborhood' | 'city';

/** מטא-דאטה של המיקום (extra_fields.geo). נכתב ע"י הגיאוקודר ועמוד דקירת המפה. */
export interface GeoMeta {
    /** הדיוק שהושג; null = ניסינו ולא מצאנו כלום */
    p: GeoPrecision | null;
    /** מתי נקבע/נוסה המיקום (ISO) */
    at: string;
    src?: 'auto' | 'owner' | 'admin';
    /** מתי נשלחה לבעלים בקשה לאשר/לדייק (ISO) — נשלחת פעם אחת בלבד */
    asked?: string;
    /** מתי הבעלים אישר את המיקום או דקר אותו (ISO) */
    ok?: string;
}

/** פין משוער — לא בית ולא נקודה שאושרה. מוצג על המפה, אבל כדאי לדייק. */
export function isApproxGeo(p: GeoPrecision | null | undefined): boolean {
    return p !== 'pin' && p !== 'address';
}

export interface Gemach {
    id: string;
    name: string;
    /** הנושא הראשי — זה שמוצג בכרטיס ובאווטאר. תמיד הראשון ב-`categories`. */
    category: string;
    /** כל הנושאים של הגמ"ח (הראשי ראשון). גמ"ח אחד יכול לשרת כמה נושאים —
     *  גמ"ח שמשאיל גם ציוד רפואי וגם ריהוט יימצא בשני הסינונים.
     *  ריק/undefined ברשומות ישנות → נופלים ל-`category` בלבד. */
    categories?: string[];
    city: string;
    neighborhood?: string;
    phone?: string;
    description: string;
    tags: string[];
    contact?: string;
    /** איש קשר וטלפון נוספים (extra_fields.contact2 / phone2). אופציונליים,
     *  ונחשפים בדף הגמ"ח באותה לחיצת "גלה טלפון" כמו הראשיים. */
    contact2?: string;
    phone2?: string;
    link?: string;
    /** דרכי תרומה לפעילות הגמ"ח — אופציונלי, ממולא ע"י הבעלים בטופס
     *  (extra_fields.donate_options). כמה דרכים במקביל: ביט, פייבוקס, העברה
     *  בנקאית, הוראת קבע, קישור, אחר. די באחת כדי שכפתור "תרום לפעילות זו"
     *  יופיע בכרטיס. ראו DONATE_KINDS. */
    donateOptions?: DonateOption[];
    notes?: string;
    address?: string;
    /** שעות פעילות. JSON מובנה (ראו $lib/openingHours) או טקסט חופשי ברשומות ישנות */
    hours?: string;
    /** קומה / מספר דירה / הוראות הגעה — משותפים עם "קהילה בשכונה"
     *  (extra_fields.floor / apartment / arrival_notes) */
    floor?: string;
    apartment?: string;
    arrivalNotes?: string;
    /** הבעלים ביקש לא לפרסם את הכתובת המדויקת (extra_fields.hide_address).
     *  בציבור מוצגים רק שכונה/עיר; רחוב, קומה, דירה והוראות הגעה נשארים
     *  ב-DB (לעריכה) אבל לא נשלחים לדפדפן, והפין במפה יורד לרמת שכונה/עיר. */
    hideAddress?: boolean;
    /** הבעלים בחר לקבל ב-SMS הודעות שמבקרים שולחים מדף הגמ"ח
     *  (extra_fields.notify_inquiries). ראו $lib/server/inquiry. */
    notifyInquiries?: boolean;
    /** מי שקיבל את הזמנת ה-SMS דיווח "הגמ"ח לא שלי" — הנייד בכרטיס כנראה שגוי
     *  (extra_fields.wrong_phone, ISO). מדליק התראת אדמין ועוצר SMS נוספים. */
    wrongPhone?: string;
    /** שדרוג בתשלום (50 ₪ לחודש): הלוגו של הגמ"ח מחליף את הפין במפה של
     *  "קהילה בשכונה" (extra_fields.map_logo). 'requested' = ביקש וממתין לתשלום/אישור,
     *  'active' = שולם ואושר ע"י אדמין. */
    mapLogo?: 'requested' | 'active';
    /** קואורדינטות למפה של "קהילה בשכונה". נגזרות אוטומטית מהכתובת/עיר בעת שמירה. */
    lat?: number | null;
    lng?: number | null;
    /** איך נקבע הפין (extra_fields.geo) — ראה GeoMeta. חסר בפריטים ותיקים. */
    geo?: GeoMeta;
    icon?: string;
    /** תמונה/לוגו של הגמ"ח — כתובת https או data URI. ריק = נופלים לאימוג'י */
    image?: string;
    /** גלריית תמונות לדף הגמ"ח. משותפת עם "קהילה בשכונה" (extra_fields.images) */
    gallery?: string[];
    /** מיקום-ותקריב פר-תמונה במשבצות התצוגה (extra_fields.image_fit).
     *  מפתחות: 'logo' או אינדקס גלריה כמחרוזת. ראו $lib/imageFit. */
    imageFit?: Record<string, ImageFit>;
    /** ידני: מיקום בסידור. קטן יותר = מופיע קודם. undefined = בסוף */
    order?: number;
    /** מוצמד לראש הרשימה */
    featured?: boolean;
    /** מקור הפריט — 'strapi' (חי/נערך בפאנל) או מזהה מקורי של פריט סטטי שיובא */
    sourceId?: string;
    /** האם הפריט מנוהל ב-DB (ניתן לעריכה/מחיקה בפאנל) */
    managed?: boolean;
    /** מזהה-הבעלים (user_id ב-Strapi). שרת-בלבד: מאוכלס רק בשליפת פריט בודד
     *  לעריכה (getGemachById) ולעולם לא ברשימות הציבוריות — כדי לא לחשוף מיילים. */
    ownerId?: string;
    /** מצב פרסום (status1 ב-Strapi): 'active' מוצג באתר, 'draft' מוסתר.
     *  קיים רק בפריטים מנוהלים. */
    status?: string;
    /** חותמת "מאושר" — הגמ"ח עבר בדיקת מערכת (extra_fields.verified).
     *  ניתנת/מוסרת ע"י אדמין בתפריט הניהול. */
    verified?: boolean;
    /** גמ"ח חדש מהטופס הציבורי שממתין לעין אדמין (extra_fields.needs_review).
     *  מדליק את בועת ההתראות ותג "חדש" ב-/admin/gemachim עד שאדמין מסמן
     *  "נבדק" או מעניק תו תקן. */
    needsReview?: boolean;
    /** טיוטת-אורח (extra_fields.guest_claim) — גמ"ח שאורח שלח וממתין לפרסום
     *  או דחייה ידניים. נספר בבועת ההתראות; מובחן מטיוטות הגילוי החכם. */
    guestClaim?: boolean;
    /** מתי הרשומה נוצרה ב-Strapi (ISO). קיים רק בפריטים מנוהלים —
     *  לרשימה הסטטית אין תאריך. משמש את גרף הגידול בדף הסטטיסטיקה. */
    createdAt?: string;
    /** מתי הגמ"ח הצטרף למאגר בפועל (ISO): תאריך האישור/הפרסום של טיוטה, ואם לא
     *  עבר דרך טיוטה — תאריך היצירה. לפי זה נקבעים "גמ"חים חדשים" והמיון ברשימות. */
    joinedAt?: string;
}

/** הצורה שרשימות ציבוריות (דף הבית, /gemachim, "גמ"חים נוספים") מעבירות
 *  ללקוח: בלי הטלפון — הוא נחשף רק בעמוד הגמ"ח, אחרי "גלה טלפון" (פרסומת).
 *  hasPhone מאפשר להעדיף פריטים שיש להם טלפון בלי לחשוף את המספר. */
export type ListGemach = Omit<Gemach, 'phone' | 'phone2'> & { hasPhone?: boolean };

/** כל מפתחות הנושאים של הגמ"ח, הראשי ראשון — נקודת האמת היחידה לסינון ולתצוגה.
 *  עובד גם על רשומות ישנות שיש להן רק `category`. */
export function categoryKeys(g: { category?: string; categories?: string[] }): string[] {
    const keys = (g.categories ?? []).filter(Boolean);
    if (g.category && !keys.includes(g.category)) keys.unshift(g.category);
    return keys;
}

export interface CategoryDef {
    key: string;
    label: string;
    icon: string;
    /** תמונת נושא לאריח הקטגוריה (webp מתוך /images/categories). ריק = נופלים לאימוג'י.
     *  התמונות יובאו מ"קהילה בשכונה" (דף "למסירה") — משותפות בין האתרים לפי נושא. */
    image?: string;
}

// ברירת המחדל של הקטגוריות. הרשימה נגזרת מהקטגוריות המובילות באינדקסי
// הגמ"חים הגדולים בארץ (גמ"ח קליק, gindex) — שמחות/אירועים, כספים, שבת
// וחגים, רכב, אירוח ואבלות הם מהנפוצים ביותר ולכן קיבלו קטגוריה משלהם.
// ניתן לערוך/להוסיף קטגוריות בפאנל הניהול (/admin/categories) — מה שנשמר שם
// גובר על הרשימה הזו.
// תמונות נושא לקטגוריות — חלקן יובאו מ"קהילה בשכונה" (דף "למסירה") וחלקן
// נחתכו כאן ידנית לריבוע. מוצגות באריחים במקום האימוג'י. קטגוריות שעוד אין
// להן תמונה (שמחות ואירועים, שבת וחגים, רכב והסעות, תפילה) נשארות עם אימוג'י;
// ב-'judaism' אייקון המנורה נשאר כנפילה-לאחור לתמונה שבורה.
const CAT_IMG = (name: string) => `/images/categories/${name}.webp`;

/** זום-פנימה פר-קטגוריה לתמונות הנושא: תמונות הקולאז' 341×341 (ביגוד, כלים,
 *  חשמל...) מגיעות עם מסגרת קרם אפויה ולא-אחידה בקצוות. הגדלה מעבר לריבוע +
 *  חיתוך-מרכז (overflow:hidden אצל המציג) מעלימה אותה לגמרי. הערכים אומתו
 *  חזותית (ffmpeg crop). תמונות מלאות מקבלות זום עדין בלבד, ומה שנחתך כאן
 *  ידנית (ספרים, מזון, מיזמים, כספים) — 1.0, בלי זום.
 *  חל בכל מקום שתמונת קטגוריה מוצגת: אריחי דף הבית, באנר כרטיס גמ"ח
 *  שנופל לתמונת הקטגוריה, והתצוגה המקדימה ב-/admin/categories. */
export const CAT_ZOOM: Record<string, number> = {
    clothing: 1.20,       // clothing.webp — מסגרת קרם בקצוות
    tools: 1.28,
    books: 1.00,          // books.webp — חיתוך ידני צמוד, אין מסגרת להעלים
    food: 1.00,           // food.webp — כנ"ל
    electronics: 1.20,    // מסגרת קרם דקה בקצה הימני
    judaism: 1.14,        // judaism.webp — הבהרה רכה בקצוות סביב הטלית
    initiatives: 1.00,    // initiatives.webp — חיתוך ידני סביב הסמל, זום יקצץ אותו
    money: 1.00,          // money.webp — חותמת "כשר ללא ריבית" צמודה לפינה, זום יחתוך אותה
};
export const catZoom = (key: string) => CAT_ZOOM[key] ?? 1.06;

export const categories: CategoryDef[] = [
    { key: 'clothing', label: 'ביגוד', icon: '👕', image: CAT_IMG('clothing') },
    { key: 'baby', label: 'תינוקות', icon: '🍼', image: CAT_IMG('baby') },
    { key: 'books', label: 'ספרים', icon: '📚', image: CAT_IMG('books') },
    { key: 'furniture', label: 'ריהוט', icon: '🪑', image: CAT_IMG('furniture') },
    { key: 'medical', label: 'ציוד רפואי ותרופות', icon: '🏥', image: CAT_IMG('medical') },
    { key: 'food', label: 'מזון', icon: '🥫', image: CAT_IMG('food') },
    { key: 'tools', label: 'כלים', icon: '🔧', image: CAT_IMG('tools') },
    { key: 'wedding', label: 'חתונה', icon: '💍', image: CAT_IMG('wedding') },
    { key: 'events', label: 'שמחות ואירועים', icon: '🎉' },
    { key: 'money', label: 'כספים והלוואות', icon: '💰', image: CAT_IMG('money') },
    { key: 'judaism', label: 'יהדות', icon: '🕎', image: CAT_IMG('judaism') },
    { key: 'holidays', label: 'שבת וחגים', icon: '🕯️' },
    { key: 'electronics', label: 'חשמל ומחשבים', icon: '💻', image: CAT_IMG('electronics') },
    { key: 'transport', label: 'רכב והסעות', icon: '🚗' },
    { key: 'hosting', label: 'אירוח ולינה', icon: '🏠', image: CAT_IMG('hosting') },
    { key: 'toys', label: 'צעצועים ומשחקים', icon: '🧸', image: CAT_IMG('kids') },
    { key: 'prayer', label: 'תפילה ובקשת רחמים', icon: '🙏' },
    { key: 'mourning', label: 'אבלות', icon: '🤍', image: CAT_IMG('mourning') },
    { key: 'initiatives', label: 'מיזמים חשובים לציבור', icon: '🌟', image: CAT_IMG('initiatives') },
    { key: 'other', label: 'אחר', icon: '📦', image: CAT_IMG('other') },
];

export { cities } from './cities';

export const gemachim: Gemach[] = [
    {
        id: '1',
        name: 'גמח ביגוד קרית משה',
        category: 'clothing',
        city: 'ירושלים',
        neighborhood: 'קרית משה',
        phone: '02-5001234',
        description: 'ביגוד לכל הגילאים, גברים נשים וילדים. ניתן לקבל ולמסור בכל יום א-ה 9:00-13:00',
        tags: ['ביגוד', 'ילדים', 'מבוגרים', 'קרית משה'],
    },
    {
        id: '2',
        name: 'גמח ציוד רפואי ירושלים',
        category: 'medical',
        city: 'ירושלים',
        neighborhood: 'גילה',
        phone: '02-6781234',
        description: 'כיסאות גלגלים, קביים, הליכונים, מיטות בית חולים. השאלה ללא עלות.',
        tags: ['כיסא גלגלים', 'קביים', 'הליכון', 'ציוד רפואי'],
    },
    {
        id: '3',
        name: 'גמח ספרי קודש – בני ברק',
        category: 'judaism',
        city: 'בני ברק',
        phone: '03-5671234',
        description: 'ספרי תורה, גמרות, סידורים, ספרי הלכה. השאלה לתקופה ממושכת.',
        tags: ['ספרים', 'יהדות', 'גמרא', 'סידור'],
    },
    {
        id: '4',
        name: 'גמח תינוקות חיפה',
        category: 'baby',
        city: 'חיפה',
        phone: '04-8561234',
        description: 'עגלות, כיסאות בטיחות לרכב, מיטות תינוק, ציוד האכלה. לבני זוג חדשים.',
        tags: ['עגלה', 'תינוק', 'כיסא בטיחות', 'מיטת תינוק'],
    },
    {
        id: '5',
        name: 'גמח ריהוט לנזקקים – תל אביב',
        category: 'furniture',
        city: 'תל אביב',
        phone: '03-7241234',
        description: 'ריהוט משומש במצב טוב לזוגות מתחתנים ומשפחות נזקקות. נא לתאם מראש.',
        tags: ['ריהוט', 'שולחן', 'כיסא', 'מיטה', 'ארון'],
    },
    {
        id: '6',
        name: 'גמח ביגוד כלה',
        category: 'wedding',
        city: 'ירושלים',
        neighborhood: 'מאה שערים',
        phone: '02-5411234',
        description: 'שמלות כלה, שמלות ערב, אביזרי חתונה. לנשים בלבד.',
        tags: ['שמלת כלה', 'חתונה', 'ערב', 'אישה'],
    },
    {
        id: '7',
        name: 'גמח מזון לשבת – רמת גן',
        category: 'food',
        city: 'רמת גן',
        phone: '03-6731234',
        description: 'מנות שבת מוכנות למשפחות נזקקות. הרשמה עד יום ד. חלק מהוצאות הקהילה.',
        tags: ['מזון', 'שבת', 'ארוחה', 'נזקקים'],
    },
    {
        id: '8',
        name: 'גמח כלים לבישול – בני ברק',
        category: 'tools',
        city: 'בני ברק',
        phone: '03-5781234',
        description: 'סירים, תבניות, כלי אפייה. לאירועים ולשמחות. החזרה תוך שבוע.',
        tags: ['כלים', 'סירים', 'אפייה', 'אירוע'],
    },
    {
        id: '9',
        name: 'גמח ספרי לימוד – נתניה',
        category: 'books',
        city: 'נתניה',
        phone: '09-8321234',
        description: 'ספרי לימוד לכל הכיתות. להשאלה לשנת לימודים שלמה.',
        tags: ['ספרים', 'לימוד', 'ילדים', 'בית ספר'],
    },
    {
        id: '10',
        name: 'גמח ציוד רפואי חיפה',
        category: 'medical',
        city: 'חיפה',
        neighborhood: 'הדר',
        phone: '04-8671234',
        description: 'גבס, קביים, משענות, מד לחץ דם, מד סוכר. ניתן לאסוף בכל שעות היום.',
        tags: ['ציוד רפואי', 'גבס', 'קביים', 'מד לחץ דם'],
    },
    {
        id: '11',
        name: 'גמח ביגוד לגברים – מודיעין',
        category: 'clothing',
        city: 'מודיעין',
        phone: '08-9761234',
        description: 'חליפות, חולצות, מכנסיים לגברים. כולל ביגוד לאירועים שמחים.',
        tags: ['ביגוד', 'גברים', 'חליפה', 'אירוע'],
    },
    {
        id: '12',
        name: 'גמח תינוקות ירושלים',
        category: 'baby',
        city: 'ירושלים',
        neighborhood: 'בית הכרם',
        phone: '02-6421234',
        description: 'ציוד מלא לתינוקות: עגלה, מיטה, כיסא נדנדה, צעצועים.',
        tags: ['תינוק', 'עגלה', 'מיטה', 'צעצועים'],
    },
];
