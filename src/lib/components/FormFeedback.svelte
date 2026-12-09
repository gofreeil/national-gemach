<script lang="ts">
	// משוב הטופס — ליד כפתור השליחה ובטווח הראייה (ראו $lib/forgivingForm.svelte).
	// הודעה בראש הדף או ליד שדה שנגלל החוצה = "לחצתי ולא קרה כלום".
	import type { Snippet } from 'svelte';
	import type { ForgivingForm } from '$lib/forgivingForm.svelte';

	let {
		ff,
		error = '',
		children,
	}: {
		ff: ForgivingForm;
		/** שגיאה שהשרת החזיר (form?.error) */
		error?: string | null;
		/** תוספת אחרי ההודעה, למשל קישור "לכרטיס הקיים" */
		children?: Snippet;
	} = $props();

	// בזמן שליחה חוזרת לא מציגים את שגיאת השרת הישנה
	const text = $derived(ff.message || (ff.busy ? '' : (error ?? '')));
</script>

<!-- הקופסה תמיד כהה: על הרקע הוורוד אסור טקסט בהיר/אפור ישירות -->
<div id={ff.id} aria-live="assertive">
	{#if ff.missing.length || ff.invalid.length}
		<div
			role="alert"
			class="mt-5 rounded-xl border border-amber-400/60 bg-amber-950/90 px-4 py-3 text-sm font-semibold text-amber-100 shadow-md"
		>
			<p class="font-black">⚠️ עדיין לא נשלח</p>
			{#if ff.missing.length}
				<p class="mt-1">חסר למלא: {ff.missing.join(' · ')}</p>
			{/if}
			{#if ff.invalid.length}
				<p class="mt-1">הערך לא תקין: {ff.invalid.join(' · ')}</p>
			{/if}
		</div>
	{:else if text}
		<div
			role="alert"
			class="mt-5 rounded-xl border border-red-400/60 bg-red-950/90 px-4 py-3 text-sm font-semibold text-red-100 shadow-md"
		>
			{text}
			{@render children?.()}
		</div>
	{/if}
</div>

<style>
	/* מהבהב תיבת סימון חסרה (flash ב-$lib/formFeedback) */
	:global(.ff-flash) {
		animation: ff-flash 0.45s ease-in-out 4;
	}
	@keyframes -global-ff-flash {
		50% {
			outline: 3px solid #fb923c;
			outline-offset: 3px;
			background-color: rgb(251 146 60 / 0.25);
		}
	}
</style>
