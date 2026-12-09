// טפסים סלחניים: ערך שלא מתאים למאגר לא מפיל שמירה — מתאימים אותו ושומרים.
// (אותו עיקרון כמו index/src/lib/fieldLimits.js, ראו ~/.claude/patterns/forgiving-forms.md)
//
// עמודות ה-string של `items` ב-Strapi (category, contact, phone, address, icon, color,
// neighborhood, city, user_id) מוגבלות ל-255 תווים. ערך ארוך יותר לא נדחה בצורה מסודרת:
// מסד הנתונים נכשל, Strapi מחזיר 500 גנרי והגמ"ח כולו לא נשמר בגלל שדה אחד.
// `label` ו-`description` הן עמודות text (בלי הגבלה) ו-`extra_fields` הוא JSON (עד ~1MB).
//
// הקובץ טהור (בלי גישה לשרת) כדי שהשרת והלקוח יתאימו את אותם ערכים באותו אופן.

export const STRING_MAX = 255;

/** חותך ערך לאורך שעמודת string מקבלת. ריק/חסר → undefined. */
export function clip(v: string | undefined | null, max = STRING_MAX): string | undefined {
	if (v == null || v === '') return undefined;
	return v.length > max ? v.slice(0, max) : v;
}

/** אורך מקסימלי לקישור שנשמר ב-JSON (אין שם עמודה, אבל כתובת של אלפי תווים היא זבל) */
const LINK_MAX = 2000;

/** סימני פיסוק שנדבקים לסוף כתובת כשמעתיקים אותה מתוך משפט */
const TRAILING_PUNCT = /[.,;:!?)\]}>"'»“”’׳״…]+$/;

/**
 * מחלץ כתובת http/https תקינה מתוך מה שהמשתמש הקליד או הדביק.
 *   • הודעה שלמה עם קישור בתוכה ("הצטרפו: https://chat.whatsapp.com/abc.") → הקישור עצמו
 *   • כתובת בלי סכמה (www.x.co.il/a, x.co.il) → מוסיפים https://
 *   • אין שום קישור בטקסט → מחרוזת ריקה (הקישור לא נשמר, השאר כן)
 * הערך נכתב היישר ל-href בכרטיס, ולכן רק http/https עם שם מארח עם נקודה.
 */
export function cleanLink(raw: string | null | undefined): string {
	const text = (raw ?? '').trim();
	if (!text) return '';

	let cand =
		text.match(/https?:\/\/[^\s<>"“”]+/i)?.[0] ??
		text.match(/\bwww\.[^\s<>"“”]+/i)?.[0] ??
		(/^[^\s/@]+\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(text) ? text : '');
	if (!cand) return '';

	cand = cand.replace(TRAILING_PUNCT, '');
	if (!/^https?:\/\//i.test(cand)) cand = `https://${cand}`;
	if (cand.length > LINK_MAX) cand = cand.split(/[?#]/)[0];
	if (cand.length > LINK_MAX) return '';

	try {
		const u = new URL(cand);
		if (!['https:', 'http:'].includes(u.protocol)) return '';
		if (!u.hostname.includes('.')) return '';
		return cand;
	} catch {
		return '';
	}
}
