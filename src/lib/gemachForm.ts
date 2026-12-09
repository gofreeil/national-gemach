// פענוח טופס הגמ"ח — משותף לשרת (יצירה/עדכון ב-Strapi) וללקוח (שמירת טיוטה
// אוטומטית ב-localStorage, ראה $lib/formDraft). לכן הקובץ טהור: בלי גישה ל-DB,
// בלי משתני סביבה, ובלי import מ-$lib/server — מה שמאפשר לשני הצדדים לפענח
// את אותם שדות בדיוק, כך ששדה חדש בטופס נשמר בטיוטה בלי עבודה נוספת.

import { parseImageFitMap, type ImageFit } from '$lib/imageFit';
import { parseDonateOptions, type DonateOption } from '$lib/gemachData';
import { STRING_MAX, cleanLink } from '$lib/fieldLimits';

export interface CreateGemachInput {
    name: string;
    category: string;       // sub-category key (clothing, baby, ...) — הנושא הראשי
    categories?: string[];  // כל הנושאים, הראשי ראשון (extra_fields.gmach_types)
    city: string;
    neighborhood?: string;
    address?: string;
    phone?: string;
    contact?: string;
    /** איש קשר וטלפון נוספים — אופציונליים (extra_fields.contact2 / phone2) */
    contact2?: string;
    phone2?: string;
    description?: string;
    hours?: string;         // JSON של $lib/openingHours, או טקסט חופשי ישן
    floor?: string;
    apartment?: string;
    arrivalNotes?: string;
    /** לא לפרסם את הכתובת המדויקת (extra_fields.hide_address) */
    hideAddress?: boolean;
    /** הבעלים בחר לקבל פניות מהאתר ב-SMS (extra_fields.notify_inquiries) */
    notifyInquiries?: boolean;
    /** לוגו על המפה (extra_fields.map_logo) — ראו Gemach.mapLogo */
    mapLogo?: 'requested' | 'active';
    icon?: string;
    image?: string;         // כתובת https או data URI — נשמר ב-extra_fields.logo
    link?: string;
    /** דרכי תרומה לפעילות (extra_fields.donate_options) — ראו DONATE_KINDS ב-$lib/gemachData */
    donateOptions?: DonateOption[];
    notes?: string;
    logoBase64?: string;
    images?: string[];
    /** מיקום-ותקריב פר-תמונה (extra_fields.image_fit): 'logo' | אינדקס גלריה */
    imageFit?: Record<string, ImageFit>;
    tags?: string[];
    order?: number;
    featured?: boolean;
    sourceId?: string;      // מזהה מקורי בעת ייבוא הרשימה הסטטית
    status?: string;        // ברירת מחדל 'active'
    lat?: number | null;    // פין מפורש (אחרת נגזר מהכתובת/עיר)
    lng?: number | null;
}

/**
 * כתובת תמונה מותרת: https/http, data URI של תמונה, או נתיב יחסי בתוך האתר.
 * חוסם `javascript:` וכל סכמה אחרת — הערך נכתב היישר ל-src בכרטיס.
 */
export function isSafeImageSrc(src: string): boolean {
	if (src.startsWith('/')) return true;
	if (/^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);base64,/i.test(src)) return true;
	try {
		return ['https:', 'http:'].includes(new URL(src).protocol);
	} catch {
		return false;
	}
}

/** קישור יוצא מותר: http/https בלבד — הערך נכתב היישר ל-href בכרטיס. */
export function isSafeHttpUrl(url: string): boolean {
	try {
		return ['https:', 'http:'].includes(new URL(url).protocol);
	} catch {
		return false;
	}
}

/**
 * מפענח את נתוני טופס הגמ"ח (משותף ליצירה ולעריכה).
 * `input` מוחזר תמיד (לזריעת הטופס מחדש בעת שגיאה); `error` מוגדר רק אם חסר שדה חובה.
 *
 * טופס סלחני (~/.claude/patterns/forgiving-forms.md): שדה אופציונלי לא תקין לא מפיל שמירה.
 * מתאימים ושומרים — חותכים שדות string ל-255 תווים (עמודות Strapi; אחרת 500 והגמ"ח כולו
 * לא נשמר), ממצים קישור מטקסט שהודבק, ומשמיטים קישור שאי אפשר לחלץ ממנו כתובת.
 * `adjusted` = מה הותאם/הושמט (לרישום ביומן). `keepRaw` — לטיוטה ב-localStorage: שומרים בדיוק
 * מה שהוקלד, בלי התאמות (חצי קישור שעוד מוקלד לא ייעלם).
 */
export function parseGemachForm(
	form: FormData,
	opts: { admin?: boolean; keepRaw?: boolean } = {},
): { input: CreateGemachInput; error?: string; adjusted: string[] } {
	const raw = !!opts.keepRaw;
	const adjusted: string[] = [];
	const str = (k: string): string | undefined => {
		const v = ((form.get(k) as string) ?? '').trim();
		return v === '' ? undefined : v;
	};
	/** שדה שנשמר בעמודת string של Strapi (255 תווים): חותכים ולא נופלים ב-500 */
	const col = (k: string, label: string): string | undefined => {
		const v = str(k);
		if (raw || !v || v.length <= STRING_MAX) return v;
		adjusted.push(`${label} נחתך ל-${STRING_MAX} תווים`);
		return v.slice(0, STRING_MAX);
	};

	const orderRaw = ((form.get('order') as string) ?? '').trim();
	const orderNum = orderRaw === '' ? undefined : Number(orderRaw);

	const tags = ((form.get('tags') as string) ?? '')
		.split(/[\n,]/)
		.map(t => t.trim())
		.filter(Boolean);

	// גלריה: שדה `images` חוזר פעם אחת לכל תמונה (hidden input לכל אחת), אבל
	// מקבלים גם בלוק של כתובת-בכל-שורה. כתובות לא-תקינות נשמטות בשקט כדי
	// ששורה אחת שגויה לא תפיל שמירה של טופס שלם.
	const images = form.getAll('images')
		.flatMap(v => String(v).split('\n'))
		.map(s => s.trim())
		.filter(s => s !== '' && isSafeImageSrc(s));

	// מיקומי התמונות: JSON שנבנה בעורך המיקוד של הטופס. ערך לא-תקין נשמט
	// בשקט — מיקום הוא קישוט, ואסור שיפיל שמירה של טופס שלם.
	let imageFit: Record<string, ImageFit> | undefined;
	try {
		imageFit = parseImageFitMap(JSON.parse((form.get('image_fit') as string) || '{}'));
	} catch { /* JSON שבור → בלי מיקומים */ }

	// נושאים: הטופס שולח `categories` פעם אחת לכל נושא מסומן, הראשון הוא הראשי.
	// `category` נשאר כנפילה-לאחור לטפסים/סקריפטים שמכירים רק שדה בודד.
	const picked = form.getAll('categories')
		.map(v => String(v).trim())
		.filter(Boolean);
	const categoriesList = [...new Set([...picked, ...(str('category') ? [str('category')!] : [])])];

	// דרכי תרומה: הטופס שולח זוג donate_kind/donate_value לכל שורה, באותו סדר
	// (ה-select וה-textarea של כל שורה סמוכים ב-DOM). שורה בלי ערך נשמטת.
	const kinds  = form.getAll('donate_kind').map(String);
	const values = form.getAll('donate_value').map(String);
	let donateOptions = parseDonateOptions(values.map((value, i) => ({ kind: kinds[i], value })));
	if (!raw) {
		// קישור תרומה שהודבק עם טקסט / בלי https:// → ממצים את הכתובת; אין מה לחלץ → השורה נשמטת
		const fixed: DonateOption[] = [];
		for (const o of donateOptions) {
			const looksLikeUrl = o.kind === 'link' || /^https?:/i.test(o.value);
			if (!looksLikeUrl || isSafeHttpUrl(o.value)) { fixed.push(o); continue; }
			const url = cleanLink(o.value);
			if (url) { fixed.push({ ...o, value: url }); adjusted.push('קישור התרומה הותאם'); }
			else adjusted.push('קישור תרומה שאינו תקין לא נשמר');
		}
		donateOptions = fixed;
	}

	// קישור הגמ"ח: ממצים כתובת מטקסט שהודבק; אין כתובת → לא שומרים אותו (ולא חוסמים)
	let link = str('link');
	if (!raw && link) {
		const url = cleanLink(link);
		if (!url) adjusted.push('הקישור לא זוהה כתובת ולא נשמר');
		else if (url !== link) adjusted.push('הקישור הותאם');
		link = url || undefined;
	}
	// כתובת תמונה שהוקלדה: אותו דבר
	let image = str('image');
	if (!raw && image && !isSafeImageSrc(image)) {
		const url = cleanLink(image);
		adjusted.push(url ? 'כתובת התמונה הותאמה' : 'כתובת התמונה לא תקינה ולא נשמרה');
		image = url || undefined;
	}

	const input: CreateGemachInput = {
		name:         str('name') ?? '',
		category:     categoriesList[0] ?? '',
		categories:   categoriesList,
		city:         col('city', 'עיר') ?? '',
		neighborhood: col('neighborhood', 'שכונה'),
		phone:        col('phone', 'טלפון'),
		address:      col('address', 'כתובת'),
		contact:      col('contact', 'איש קשר'),
		contact2:     str('contact2'),
		phone2:       str('phone2'),
		hours:        str('hours'),
		floor:        str('floor'),
		apartment:    str('apartment'),
		arrivalNotes: str('arrival_notes'),
		hideAddress:  form.get('hide_address') === 'true',
		notifyInquiries: form.get('notify_inquiries') === 'true',
		// רק אדמין מסמן "שולם" — מבעלים 'active' יורד ל-'requested'
		// (עריכת בעלים של שדרוג פעיל משמרת אותו בשרת, מול הקיים)
		mapLogo:      form.get('map_logo') === 'active' ? (opts.admin ? 'active' : 'requested')
		            : form.get('map_logo') === 'requested' ? 'requested' : undefined,
		link,
		donateOptions,
		notes:        str('notes'),
		icon:         col('icon', 'אייקון'),
		image,
		images,
		imageFit,
		description:  ((form.get('description') as string) ?? '').trim(),
		tags,
		// סידור והצמדה — רק אדמין; מבעלים מתעלמים גם מבקשה מזויפת
		order:        opts.admin && orderNum !== undefined && !isNaN(orderNum) ? orderNum : undefined,
		featured:     opts.admin ? form.get('featured') === 'true' : false
	};

	// חסרים רק שדות חובה אמיתיים — ומפרטים את כולם בבת אחת (לא אחד-אחד בכל לחיצה).
	// התיאור הוא התקציר בכרטיס שברשימות — חובה לבעלים (אדמין פטור, ראה GemachFormFields)
	const missing: string[] = [];
	if (!input.name) missing.push('שם הגמ"ח');
	if (!input.category) missing.push('נושא (לפחות אחד)');
	if (!input.city) missing.push('עיר');
	if (!opts.admin && !input.description) missing.push('תיאור קצר (מוצג בכרטיס)');
	const error = missing.length ? `חסר למלא: ${missing.join(' · ')}` : undefined;

	return { input, error, adjusted };
}

/** האם יש בטיוטה משהו ששווה לשחזר (שדה תוכן אחד לפחות) */
export function hasContent(input: CreateGemachInput | null | undefined): boolean {
	if (!input) return false;
	return !!(
		input.name || input.city || input.description || input.phone || input.address ||
		input.contact || input.contact2 || input.phone2 || input.neighborhood ||
		input.hours || input.link || input.notes || (input.donateOptions?.length ?? 0) > 0 ||
		input.icon || input.image || input.floor || input.apartment || input.arrivalNotes ||
		(input.tags?.length ?? 0) > 0 ||
		(input.images?.length ?? 0) > 0 ||
		(input.categories?.length ?? 0) > 0
	);
}
