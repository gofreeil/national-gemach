// עזרי משוב לטפסים סלחניים (ראו ~/.claude/patterns/forgiving-forms.md).
// רצים רק בדפדפן — נקראים מתוך מטפלי אירועים ומתוך use:enhance.

/** תקלת רשת / שרת שלא ענה / 5xx: הטופס נשאר מלא, ומסבירים מה לעשות */
export const NET_ERROR =
	'לא הצלחנו לשמור — החיבור לשרת נפל או שהשרת לא ענה. מה שמילאתם נשמר בטופס, נסו שוב בעוד רגע.';

/**
 * השדות שלא עוברים בדיקה (חסר שדה חובה / ערך לא בפורמט).
 * לא `:invalid` לבד — הוא תופס גם את ה-form וה-fieldset.
 */
export function invalidFields(form: HTMLFormElement): HTMLElement[] {
	return Array.from(
		form.querySelectorAll<HTMLElement>('input:invalid, select:invalid, textarea:invalid'),
	);
}

/** שם קצר וקריא לשדה, בשביל "חסר למלא: …" */
export function fieldLabel(el: HTMLElement): string {
	const input = el as HTMLInputElement;
	const raw =
		el.dataset.label ||
		el.getAttribute('aria-label') ||
		input.labels?.[0]?.textContent ||
		el.closest('label')?.textContent ||
		input.placeholder ||
		input.name ||
		'שדה חובה';
	// מורידים כוכביות חובה, נקודתיים, "(חובה)" והערות בסוגריים — נשאר השם עצמו
	const name = raw
		.replace(/\([^)]*\)/g, ' ')
		.replace(/[*:：]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return name.length > 40 ? `${name.slice(0, 40)}…` : name || 'שדה חובה';
}

/** מהבהב אלמנט (כמה פעמים) כדי שהמשתמש יבין מה נדרש ממנו — מוגדר ב-FormFeedback.svelte */
export function flash(el: Element | null | undefined): void {
	if (!el) return;
	el.classList.remove('ff-flash');
	void (el as HTMLElement).offsetWidth; // מאתחל את האנימציה אם כבר רצה
	el.classList.add('ff-flash');
	setTimeout(() => el.classList.remove('ff-flash'), 2200);
}
