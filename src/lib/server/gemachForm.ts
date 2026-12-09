// הפענוח עצמו עבר ל-$lib/gemachForm (טהור, משותף עם הלקוח שמנהל טיוטות).
// כאן נשארים רישום ההתאמות ביומן וההודעה שמוצגת אחרי כשל שמירה מול Strapi.
import { parseGemachForm as parse } from '$lib/gemachForm';
export { isSafeImageSrc } from '$lib/gemachForm';

/**
 * כמו parseGemachForm של הלקוח, ובנוסף רושם ביומן מה הותאם/נחתך/הושמט בשרת
 * (תוויות שדות בלבד, בלי תוכן) — כדי שאפשר יהיה לדעת למה שדה לא נשמר כמו שהוקלד.
 */
export function parseGemachForm(form: FormData, opts: Parameters<typeof parse>[1] = {}) {
	const res = parse(form, opts);
	if (res.adjusted.length) console.warn('[gemach form] הותאם בשרת:', res.adjusted.join(' | '));
	return res;
}

/**
 * הודעה קריאה לכשל שמירה. 413 מגיע מ-Strapi כשהרשומה (כולל התמונות שנשמרות
 * בתוכה כ-data URI) חורגת ממגבלת ה-JSON שלו — בלי זה האדמין רואה "נסה שוב"
 * ולא מבין שהתמונות הן הבעיה. בכל הנוסחים: מה שמולא נשאר בטופס.
 */
export function saveErrorMessage(e: unknown, verb: 'יצירת' | 'עדכון'): string {
	const msg = e instanceof Error ? e.message : String(e);
	if (msg.includes('413') || /payload too large/i.test(msg)) {
		return 'הרשומה כבדה מדי לשמירה — הסר תמונה מהגלריה או השתמש בכתובת URL במקום העלאת קובץ.';
	}
	if (/fetch failed|timeout|abort|ECONN|ENOTFOUND/i.test(msg)) {
		return 'אין חיבור לשרת הנתונים כרגע — מה שמילאת נשמר בטופס, נסה שוב בעוד רגע.';
	}
	if (/→ 5\d\d/.test(msg)) {
		return 'השרת לא הצליח לשמור כרגע (תקלה זמנית) — מה שמילאת נשמר בטופס, נסה שוב בעוד רגע.';
	}
	return `${verb} הגמ"ח נכשל — מה שמילאת נשמר בטופס, נסה שוב.`;
}
