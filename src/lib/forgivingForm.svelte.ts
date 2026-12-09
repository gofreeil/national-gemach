// טפסים סלחניים: מצב ופעולות משותפים לכל טופס באתר (ראו ~/.claude/patterns/forgiving-forms.md).
//
//   const ff = createForgivingForm({ onSaved: () => draft.saved() });
//   <form method="POST" novalidate use:enhance={ff.enhance}> … <FormFeedback {ff} error={form?.error} />
//
// מה זה נותן, בכל טופס:
//  • בדיקת חובה משלנו (`input:invalid`) במקום בועת הדפדפן — שלא מוצגת בדפדפני-פנים של
//    וואטסאפ/טלגרם. אומרים ליד הכפתור איזה שדה חסר, גוללים לשם, ומתמקדים בשדה הראשון.
//  • הכפתור לא נתקע לעולם: busy חוזר ל-false ב-finally.
//  • תקלת רשת / שרת שלא ענה (result.type === 'error'): לא קוראים ל-update() — הוא מרנדר
//    דף שגיאה ומוחק את הטופס. מציגים הודעה והטופס נשאר מלא.
//  • כשל שהשרת החזיר (fail): הודעה ליד הכפתור וגלילה אליה, לא בראש הדף.

import { tick } from 'svelte';
import type { ActionResult, SubmitFunction } from '@sveltejs/kit';
import { NET_ERROR, fieldLabel, flash, invalidFields } from '$lib/formFeedback';

export interface ForgivingFormOptions {
	/** מזהה אלמנט המשוב — כשיש כמה טפסים באותו דף */
	id?: string;
	/** תוצאה success/redirect, לפני update() — למשל ניקוי טיוטה (update מנווט ומפרק את הטופס) */
	onSaved?: () => void;
	/** האם update() מאפס את הטופס בהצלחה. ברירת מחדל: כמו SvelteKit (כן) */
	reset?: boolean;
	/**
	 * טיפול משלנו בתוצאה (למשל signIn אחרי הרשמה). true = טופל, בלי update();
	 * 'navigating' = טופל ועוברים דף — הכפתור נשאר חסום עד שהדף מתחלף.
	 */
	handleResult?: (result: ActionResult) => Promise<boolean | 'navigating'> | boolean | 'navigating';
	/** בדיקה נוספת לפני שליחה; מחרוזת = לעצור ולהציג אותה ליד הכפתור */
	check?: (form: HTMLFormElement) => string | null | undefined | void;
}

export function createForgivingForm(opts: ForgivingFormOptions = {}) {
	const id = opts.id ?? 'submit-feedback';
	let busy = $state(false);
	let message = $state('');
	let missing = $state<string[]>([]);
	let invalid = $state<string[]>([]);

	/** גולל אל תיבת המשוב כך שתהיה באמצע המסך (ליד הכפתור שנלחץ) */
	async function reveal() {
		await tick();
		requestAnimationFrame(() =>
			document.getElementById(id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
		);
	}

	/** מציג הודעת כשל ליד הכפתור */
	function fail(text: string) {
		missing = [];
		invalid = [];
		message = text;
		void reveal();
	}

	/**
	 * בדיקת חובה משלנו. false = יש שדות חסרים והוצגה הודעה.
	 * חסר רק אישור (תיבת סימון): גוללים אליו ומהבהבים. אחרת: הודעה ליד הכפתור + פוקוס לשדה הראשון.
	 */
	function validate(form: HTMLFormElement): boolean {
		message = '';
		const bad = invalidFields(form);
		if (!bad.length) {
			missing = [];
			invalid = [];
			const extra = opts.check?.(form);
			if (extra) {
				fail(extra);
				return false;
			}
			return true;
		}
		// חסר (ריק) מול לא-תקין (למשל אימייל בלי @) — ההודעה צריכה להגיד איזה מהשניים
		const empty = (el: HTMLElement) => (el as HTMLInputElement).validity?.valueMissing !== false;
		missing = [...new Set(bad.filter(empty).map(fieldLabel))];
		invalid = [...new Set(bad.filter((el) => !empty(el)).map(fieldLabel))];
		const isBox = (el: HTMLElement) => (el as HTMLInputElement).type === 'checkbox';
		if (bad.every(isBox)) {
			const row = bad[0].closest('label') ?? bad[0];
			row.scrollIntoView({ block: 'center', behavior: 'smooth' });
			flash(row);
		} else {
			void reveal().then(() =>
				(bad.find((el) => !isBox(el)) ?? bad[0]).focus({ preventScroll: true }),
			);
		}
		return false;
	}

	const enhanceFn: SubmitFunction = ({ formElement, cancel, submitter }) => {
		// שליחה כבר בדרך (Enter בשדה, לחיצה חוזרת) — לא שולחים שוב
		if (busy) return cancel();
		// כפתור עם formnovalidate (למשל "שליחה חוזרת") — בלי בדיקת חובה, כמו בדפדפן
		const skipCheck = submitter?.hasAttribute('formnovalidate');
		if (skipCheck) {
			message = '';
			missing = [];
			invalid = [];
		} else if (!validate(formElement)) return cancel();

		busy = true;
		return async ({ result, update }) => {
			let navigating = false;
			try {
				if (result.type === 'error') {
					// לא update(): הוא מרנדר את דף השגיאה ומוחק את מה שהוקלד
					fail(NET_ERROR);
					return;
				}
				if (result.type === 'redirect' || result.type === 'success') opts.onSaved?.();
				const handled = await opts.handleResult?.(result);
				if (handled) {
					navigating = handled === 'navigating';
					return;
				}
				await update({ reset: opts.reset });
				if (result.type === 'failure') await reveal();
			} catch (e) {
				console.warn('form result handling failed:', e);
				fail(NET_ERROR);
			} finally {
				if (!navigating) busy = false;
			}
		};
	};

	/**
	 * לטפסים שאינם action של SvelteKit (למשל signIn בצד הלקוח): בדיקת חובה + busy + finally.
	 * חריגה לא צפויה (רשת) → הודעה ליד הכפתור, והטופס נשאר מלא.
	 */
	async function run(form: HTMLFormElement, task: () => Promise<void | 'navigating'>) {
		if (busy || !validate(form)) return;
		busy = true;
		let navigating = false;
		try {
			navigating = (await task()) === 'navigating';
		} catch (e) {
			console.warn('form task failed:', e);
			fail(NET_ERROR);
		} finally {
			// עוברים דף — הכפתור נשאר חסום עד שהדף מתחלף (אחרת הוא "חוזר לחיים" לשנייה)
			if (!navigating) busy = false;
		}
	}

	return {
		get id() {
			return id;
		},
		get busy() {
			return busy;
		},
		get message() {
			return message;
		},
		get missing() {
			return missing;
		},
		get invalid() {
			return invalid;
		},
		enhance: enhanceFn,
		validate,
		fail,
		run,
		reveal,
		clear() {
			message = '';
			missing = [];
			invalid = [];
		},
	};
}

export type ForgivingForm = ReturnType<typeof createForgivingForm>;
