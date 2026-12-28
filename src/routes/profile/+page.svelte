<script lang="ts">
	import { enhance } from '$app/forms';
	import { signOut } from '@auth/sveltekit/client';
	import { adminTiles, type AdminNavRole } from '$lib/adminNav';
	import AdCardPreview from '$lib/components/AdCardPreview.svelte';
	import VisitorStatsCard from '$lib/components/VisitorStatsCard.svelte';
	import { statusView, needsRenewal, type AdStatusKind } from '$lib/adOwner';
	import FormFeedback from '$lib/components/FormFeedback.svelte';
	import { createForgivingForm } from '$lib/forgivingForm.svelte';

	/** תאריך+שעה של הפצת SMS, בשעון ישראל */
	const DATE_FMT = new Intl.DateTimeFormat('he-IL', {
		timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
	});
	function fmtDate(iso: string): string {
		const d = new Date(iso);
		return isNaN(d.getTime()) ? '' : DATE_FMT.format(d);
	}

	let { data, form } = $props();
	// טלפון בטופס שליחת הקוד: bind ולא defaultValue (ב-SSR של Svelte 5.55 defaultValue לא מרונדר,
	// ואחרי כשל בלי JS המספר חזר ריק). נזרע פעם אחת ממה שהשרת החזיר, ולא $derived מ-form:
	// תוצאה של טופס אחר בעמוד (בלי phoneValue) הייתה מוחקת את מה שהוקלד.
	// svelte-ignore state_referenced_locally
	let phoneInput = $state(form?.phoneValue ?? '');

	// תצוגה מקדימה של הפרסומת כפי שהיא מוצגת בטור (כמו במסך הניהול):
	// ריחוף על הכותרת ב"הפרסומות שלי" (דסקטופ) = הכרטיס צף לידה
	let hoverAd = $state<{ ad: any; x: number; y: number } | null>(null);
	const PREVIEW_W = 144,
		PREVIEW_H = 490; // מידות הכרטיס האמיתי בטור (144px + יחס 144/450)
	function showAdPreview(e: MouseEvent, ad: any) {
		// מסך מגע - אין ריחוף אמיתי; ההקשה פותחת את דף הנכס עם הפרסומת המלאה
		if (window.matchMedia('(hover: none)').matches) return;
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const y = Math.max(8, Math.min(window.innerHeight - PREVIEW_H - 8, r.top + r.height / 2 - PREVIEW_H / 2));
		const x = Math.max(8, r.left - PREVIEW_W - 16);
		hoverAd = { ad, x, y };
	}

	// באנר "הוסיפו נייד" — מוצג כל עוד אין למשתמש נייד מאומת, ונעלם לתמיד
	// אחרי אימות (needPhone מה-load). טופס סלחני (ראו $lib/forgivingForm.svelte): בלי בועת דפדפן
	// (לא מוצגת בדפדפני-פנים), הכפתור לא נתקע גם כשהרשת נופלת, והמספר שהוקלד נשאר.
	const ffPhone = createForgivingForm({ id: 'phone-feedback', reset: false });
	const ffVerify = createForgivingForm({ id: 'phone-verify-feedback', reset: false });
	const phoneBusy = $derived(ffPhone.busy || ffVerify.busy);

	// התפקיד מגיע מ-+layout.server (זמין בכל דף); null = משתמש רגיל
	const role = $derived(data.adminRole as AdminNavRole | null);
	const tiles = $derived(adminTiles(role, data.isOwner));

	// פרסומות שממתינות לאישור — ההתראה נגזרת מהמצב באמת (רשומות pending),
	// ולכן היא זהה אצל כל האדמינים ונעלמת מעצמה כשמישהו מאשר או דוחה.
	const pending = $derived(data.pendingAds ?? []);

	// סך הממתינים לטיפול — מגיע מה-layout (אותו חישוב של הבועה שבהאדר:
	// פרסומות + תביעות בעלות + טיוטות-אורח מטופס ההוספה; טיוטות הגילוי
	// הוחרגו בכוונה — לא דחופות), כדי שתמונת הפרופיל וההאדר יראו תמיד
	// את אותו מספר.
	const totalPending = $derived(data.pendingCount ?? 0);

	// מוני האריחים: המספר משולב בתוך שורת התיאור — אותו פונט ואותו צבע של
	// הטקסט. ההתראות (מה שממתין לטיפול) מוצגות בנפרד, כבועה בולטת בפינה.
	const stats = $derived(data.tileStats);
	function tileCount(href: string): string {
		if (!stats) return '';
		switch (href) {
			case '/admin/gemachim': return `${stats.gemachim} גמ"חים`;
			case '/admin/gemachim/complete': return `${stats.incomplete} להשלמה`;
			case '/admin/pinned': return `${stats.pinned} נעוצים`;
			case '/admin/discovery': return `${stats.drafts} טיוטות ממתינות`;
			case '/admin/ads': return `${stats.adsLive} באוויר`;
			case '/admin/claims': return `${data.pendingClaims ?? 0} ממתינות לאישור`;
			case '/admin/admins': return `${stats.admins} אדמינים`;
			case '/admin/categories': return `${stats.categories} קטגוריות`;
			default: return '';
		}
	}

	// הבועה האדומה על אריח = פריטים שממתינים לטיפול באותו מסך. הסכום של
	// שלושת אלה הוא בדיוק totalPending — הבועות על האריחים, על תמונת
	// הפרופיל ובהאדר מסונכרנות. טיוטות הגילוי אינן התראה — המונה שלהן
	// מופיע רק בשורת התיאור של האריח (tileCount).
	const tileAlerts: Record<string, number> = $derived({
		'/admin/gemachim': data.pendingDrafts ?? 0,
		'/admin/ads': pending.length,
		'/admin/claims': data.pendingClaims ?? 0
	});

	// יש תוכן לעמודה הרחבה (פאנל ניהול / "אולי שלך")? בלי — עמודה צרה ממורכזת.
	const hasSide = $derived(Boolean(role) || (data.claimable?.length ?? 0) > 0);

	function timeAgo(iso: string): string {
		const ts = Date.parse(iso);
		if (Number.isNaN(ts)) return '';
		const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
		if (mins < 1) return 'עכשיו';
		if (mins < 60) return `לפני ${mins} דק׳`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return `לפני ${hours} שע׳`;
		const days = Math.round(hours / 24);
		return days === 1 ? 'לפני יום' : `לפני ${days} ימים`;
	}

	const TONE: Record<string, string> = {
		amber: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
		emerald: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
		rose: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
		slate: 'border-[#3b5794] bg-[#1c2f5a] text-gray-300'
	};
</script>

<svelte:head><title>האזור האישי</title></svelte:head>

<div class="min-h-[80vh] px-4 py-8" dir="rtl">
	<!-- באנר "הוסיפו נייד": משתמשי Google מגיעים בלי טלפון, ובלעדיו הזיהוי
	     האוטומטי של "אולי הגמ"ח הזה שלך?" לא עובד. באנר שקט (לא חלון קופץ),
	     שני צעדים באותו מקום: נייד → קוד SMS. נעלם לתמיד אחרי אימות. -->
	{#if form?.phoneVerified}
		<div class="mx-auto mb-4 w-full rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-200 {hasSide ? 'max-w-5xl' : 'max-w-sm'}">
			✅ הנייד אומת ונשמר! אם קיים במאגר גמ"ח עם המספר הזה — הוא יופיע כאן תחת "אולי אחד מאלה שלך?".
		</div>
	{:else if data.needPhone}
		<section class="mx-auto mb-4 w-full rounded-3xl border border-amber-500/40 bg-[#16264d] p-4 shadow-2xl sm:p-5 {hasSide ? 'max-w-5xl' : 'max-w-sm'}">
			<h2 class="flex items-center gap-2 text-base font-black text-white">
				מנהלים גמ"ח? נזהה אותו בשבילכם <span aria-hidden="true">📱</span>
			</h2>
			<p class="mt-1 text-xs text-gray-300">
				הוסיפו את מספר הנייד שלכם — אם קיים במאגר כרטיס גמ"ח עם המספר הזה, נציע לכם לנהל אותו מיד, בלי טפסים ובלי המתנה לאישור.
			</p>
			{#if form?.phoneError}
				<p class="mt-2 text-xs font-bold text-rose-300">{form.phoneError}</p>
			{/if}
			{#if form?.phoneCodeSent}
				<p class="mt-2.5 text-sm font-bold text-amber-200">📲 נשלח קוד בן 6 ספרות ל-{form.phoneValue}</p>
				<form method="POST" action="?/verifyPhone" class="mt-2 flex flex-wrap items-center gap-2" novalidate
					use:enhance={ffVerify.enhance}>
					<input type="hidden" name="phone" value={form.phoneValue ?? ''} />
					<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required data-label="קוד האימות"
						placeholder="הקוד מה-SMS" dir="ltr"
						class="w-32 rounded-xl border border-amber-500/30 bg-[#0f1c3d] px-3 py-2 text-center text-sm font-bold tracking-widest text-white placeholder:text-gray-500 focus:border-amber-400 focus:outline-none" />
					<button type="submit" disabled={phoneBusy}
						class="rounded-xl bg-gradient-to-r from-amber-500 to-pink-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60">
						{phoneBusy ? 'בודק...' : 'אימות'}
					</button>
					<button type="submit" formaction="?/sendPhoneCode" formnovalidate disabled={phoneBusy}
						class="text-xs font-bold text-amber-300 hover:underline disabled:opacity-60">
						שליחה חוזרת
					</button>
				</form>
				<FormFeedback ff={ffVerify} />
			{:else}
				<form method="POST" action="?/sendPhoneCode" class="mt-2.5 flex flex-wrap items-center gap-2" novalidate
					use:enhance={ffPhone.enhance}>
					<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required data-label="מספר נייד"
						bind:value={phoneInput}
						placeholder="050-1234567" dir="ltr"
						class="w-44 rounded-xl border border-amber-500/30 bg-[#0f1c3d] px-3 py-2 text-center text-sm font-bold text-white placeholder:text-gray-500 focus:border-amber-400 focus:outline-none" />
					<button type="submit" disabled={phoneBusy}
						class="rounded-xl bg-gradient-to-r from-amber-500 to-pink-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60">
						{phoneBusy ? 'שולח...' : 'הוספת נייד'}
					</button>
				</form>
				<FormFeedback ff={ffPhone} />
			{/if}
		</section>
	{/if}

	<!-- עמודה ימנית: הכרטיס האישי והנכסים שלי זה מתחת לזה — בלי חלל ריק.
	     עמודה שמאלית (כשיש): פאנל הניהול ו"אולי שלך". -->
	<div class="mx-auto grid w-full grid-cols-1 items-start gap-4 {hasSide ? 'max-w-5xl lg:grid-cols-[20rem_minmax(0,1fr)]' : 'max-w-sm'}">
		<div class="flex min-w-0 flex-col gap-4">
			<!-- כרטיס אישי -->
			<section class="rounded-3xl border border-[#3b5794] bg-[#16264d] p-5 text-center shadow-2xl">
				<!-- תמונת הפרופיל. כשיש פריטים שממתינים לטיפול (אדמין) — בועה אדומה
				     בפינה, חצי מעל התמונה, עם אותו מספר שמוצג בהאדר ועל האריחים. -->
				<div class="relative mx-auto mb-3 h-16 w-16">
					<div class="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-pink-600 text-2xl">
						👤
					</div>
					{#if totalPending > 0}
						<a
							href="#admin"
							class="absolute -top-1 -left-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-rose-500 px-1.5 text-xs font-black leading-none text-white shadow-lg ring-2 ring-[#16264d] transition hover:bg-rose-400"
							title="{totalPending} פריטים ממתינים לטיפול"
						>
							<span class="sr-only">פריטים ממתינים לטיפול: </span>{totalPending}
						</a>
					{/if}
				</div>
				<h1 class="text-xl font-black text-white">{data.user.name || 'ברוך הבא'}</h1>
				<p class="mt-0.5 text-sm text-gray-400">{data.user.email}</p>
				{#if role}
					<p class="mt-2 inline-block rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-black text-emerald-300">
						{role === 'super_admin' ? '★ סופר-אדמין' : 'אדמין'}
					</p>
				{/if}
				<!-- התראות לטלפון במכשיר הזה (push-client.js) -->
				<gf-push style="margin-top:12px"></gf-push>

				<div class="mt-4 flex flex-col gap-2">
					<a href="https://community.gofreeil.com/profile" class="rounded-xl bg-gradient-to-r from-amber-500 to-pink-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90">
						🕊️ לפרופיל המלא בקהילה
					</a>
					<button
						type="button"
						onclick={() => signOut({ callbackUrl: '/' })}
						class="rounded-xl border border-[#3b5794] bg-[#16264d] px-4 py-2 text-sm font-bold text-gray-300 transition hover:bg-[#213569]"
					>
						התנתקות
					</button>
				</div>
			</section>

			<!-- הנכסים שלי — צמוד לכרטיס האישי, ממלא את העמודה. הניהול המלא
			     של כל פריט נשאר בדף שלו. -->
			<section class="rounded-3xl border border-[#3b5794] bg-[#16264d] p-4 shadow-2xl">
				<div class="flex items-center justify-between gap-2">
					<h2 class="flex items-center gap-1.5 text-base font-black text-white">
						<span aria-hidden="true">📢</span> הנכסים שלי
					</h2>
					<a href="/advertise/manage" class="text-xs font-bold text-blue-300 transition-colors hover:text-blue-200">לדף הנכסים ←</a>
				</div>

				{#if data.gemachim.length > 0}
					<h3 class="mt-3 mb-1.5 text-xs font-black text-gray-400">🤝 הגמ"חים שלי</h3>
					<ul class="flex flex-col gap-1.5">
						{#each data.gemachim as g (g.id)}
							<li class="flex items-center gap-2 rounded-xl border border-[#3b5794] bg-[#1c2f5a] px-3 py-2">
								<span class="text-base" aria-hidden="true">{g.icon || '🤝'}</span>
								<a href="/gemach/{g.id}" class="min-w-0 flex-1">
									<span class="block truncate text-sm font-bold text-white">{g.name}</span>
									<span class="block truncate text-[11px] text-gray-400">
										{#if g.status === 'draft'}<span class="font-bold text-amber-300">⏳ ממתין לאישור</span>{:else}<span class="font-bold text-emerald-300">● באוויר</span>{/if}
										· 📍 {g.city}
									</span>
								</a>
								<a href="/gemach/{g.id}/edit" class="flex-shrink-0 rounded-lg bg-gradient-to-r from-amber-500 to-pink-600 px-2 py-1 text-xs font-bold text-white transition hover:opacity-90" title="עריכה">✏️</a>
							</li>
						{/each}
					</ul>
				{/if}

				<div class="mt-3 mb-1.5 flex items-center justify-between gap-2">
					<h3 class="text-xs font-black text-gray-400">📢 הפרסומות שלי</h3>
					<a href="/advertise" class="text-xs font-bold text-blue-300 transition-colors hover:text-blue-200">➕ חדשה</a>
				</div>
				{#if data.loadFailed}
					<div class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-bold text-rose-200">
						לא הצלחנו לטעון את הפרסומות שלך כרגע. רעננו את העמוד בעוד רגע.
					</div>
				{:else if data.ads.length === 0}
					<p class="rounded-xl border border-[#3b5794] bg-[#1c2f5a] px-3 py-2.5 text-xs text-gray-300">
						אין לך עדיין פרסומות. <a href="/advertise" class="font-bold text-blue-300 hover:text-blue-200">לפרסום באתר ←</a>
					</p>
				{:else}
					<ul class="flex flex-col gap-1.5">
						{#each data.ads as ad (ad.id)}
							{@const sv = statusView(ad.status as AdStatusKind, ad.expiresAt)}
							<li>
								<a
									href="/advertise/manage/{ad.id}"
									class="block rounded-xl border border-[#3b5794] bg-[#1c2f5a] px-3 py-2 transition-colors hover:bg-[#2a4379]"
								>
									<span class="flex items-center justify-between gap-2">
										<!-- svelte-ignore a11y_no_static_element_interactions -->
										<span
											class="truncate text-sm font-bold text-white underline decoration-dotted underline-offset-4"
											onmouseenter={(e) => showAdPreview(e, ad)}
											onmouseleave={() => (hoverAd = null)}
											title="תצוגה מקדימה של הפרסומת כפי שהיא מוצגת באתר">{ad.title}</span
										>
										<span class="flex-shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold {TONE[sv.tone]}">{sv.label}</span>
									</span>
									<span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gray-400">
										<span>צפיות <b class="font-black tabular-nums text-white">{ad.totals.impressions}</b></span>
										<span>הקלקות <b class="font-black tabular-nums text-white">{ad.totals.clicks}</b></span>
										<span>פניות <b class="font-black tabular-nums text-emerald-300">{ad.totals.leads}</b></span>
										{#if needsRenewal(ad.status as AdStatusKind, ad.expiresAt)}
											<span class="font-bold text-amber-300">⏳ לחידוש</span>
										{/if}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>

		{#if hasSide}
			<div class="flex min-w-0 flex-col gap-4">
				<!-- זיהוי אוטומטי: גמ"חים שהטלפון שלהם תואם לשל המשתמש — "אולי שלך?".
				     מוצג רק כשנמצאה התאמה. הבקשה עצמה נשלחת מדף הגמ"ח (כפתור "זה שלי"). -->
				{#if data.claimable && data.claimable.length > 0}
					<section class="rounded-3xl border border-blue-500/40 bg-blue-500/10 p-4 shadow-2xl sm:p-5">
						<h2 class="flex items-center gap-2 text-base font-black text-white">
							<span aria-hidden="true">🤝</span> אולי אחד מאלה שלך?
						</h2>
						<p class="mt-1 text-xs text-gray-300">
							מצאנו גמ"חים עם מספר טלפון שתואם לשלך. אם הגמ"ח שלך — פתח אותו, אמת בקוד SMS לטלפון שבכרטיס וקבל את הניהול מיד.
						</p>
						<ul class="mt-2.5 flex flex-col gap-1.5">
							{#each data.claimable as g (g.id)}
								<li>
									<a
										href={`/gemach/${g.id}`}
										class="flex items-center justify-between gap-3 rounded-xl border border-blue-500/30 bg-[#1c2f5a] px-3 py-2 transition hover:bg-[#2a4379]"
									>
										<span class="min-w-0">
											<span class="block truncate text-sm font-bold text-white">{g.name}</span>
											{#if g.city}<span class="text-[11px] text-gray-400">📍 {g.city}</span>{/if}
										</span>
										<span class="flex-shrink-0 text-xs font-bold text-blue-300">זה שלי ←</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				<!-- פאנל הניהול חי כאן, ולא ככפתור נפרד בהדר. id="admin" נשאר כעוגן
				     לקישור ישיר (/profile#admin). -->
				{#if role}
					<section
						id="admin"
						class="rounded-3xl border border-emerald-500/30 bg-[#16264d] p-4 shadow-2xl sm:p-5"
					>
						<div>
							<h2 class="flex items-center gap-2 text-lg font-black text-white">
								<span aria-hidden="true">🛠️</span> ניהול האתר
							</h2>
							<p class="mt-0.5 text-xs text-gray-400">כל מסכי הניהול — פרוסים כאן, בלחיצה אחת</p>
						</div>

						<!-- התראת אישור פרסומות — הדבר הראשון שאדמין רואה בפאנל, ונשארת
						     כאן אצל כולם עד שמישהו מאשר/דוחה. הפריטים והכפתור זה לצד זה
						     כדי לא להוסיף קומה שדורשת גלילה. -->
						{#if pending.length > 0}
							<div class="mt-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5">
								<div class="flex flex-wrap items-center justify-between gap-3">
									<p class="flex items-center gap-2 font-black text-rose-100">
										<span class="relative flex h-2.5 w-2.5" aria-hidden="true">
											<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75"></span>
											<span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500"></span>
										</span>
										{pending.length === 1
											? 'פרסומת אחת ממתינה לאישור'
											: `${pending.length} פרסומות ממתינות לאישור`}
									</p>
									<a
										href="/admin/ads"
										class="rounded-full bg-gradient-to-r from-rose-600 to-pink-600 px-3 py-1.5 text-xs font-bold text-white shadow-lg transition hover:opacity-90"
									>
										לאישור עכשיו ←
									</a>
								</div>
								<!-- הפרסומת עצמה מוצגת כאן — תמונה, כותרת ותוכן — כדי שכל אדמין
								     יראה מיד על מה מדובר. לחיצה מובילה לכרטיס המלא במסך האישור. -->
								<ul class="mt-3 flex flex-col gap-2">
									{#each pending as ad (ad.id)}
										<li>
											<a
												href="/admin/ads#ad-{ad.id}"
												class="flex items-stretch overflow-hidden rounded-2xl border border-rose-500/30 bg-[#1c2f5a] transition hover:border-rose-400/70 hover:bg-[#2a4379]"
											>
												<span class="relative block w-28 flex-shrink-0 self-stretch overflow-hidden bg-black/30 sm:w-32">
													{#if ad.mainImage}
														<img
															src={ad.mainImage}
															alt={ad.title}
															class="absolute inset-0 h-full w-full object-cover"
														/>
													{:else}
														<span
															class="absolute inset-0"
															style="background: {ad.gradient || 'linear-gradient(135deg, #f59e0b, #ea580c)'}"
														></span>
													{/if}
												</span>
												<span class="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3 py-2.5">
													<span class="truncate font-black text-white">{ad.title}</span>
													{#if ad.subtitle}
														<span class="truncate text-xs text-gray-300">{ad.subtitle}</span>
													{/if}
													{#if ad.hoverText}
														<span class="truncate text-xs text-amber-200">{ad.hoverText}</span>
													{/if}
													<span class="flex flex-wrap items-center gap-2">
														{#if ad.cta}
															<span
																class="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
																style="background: {ad.gradient || 'linear-gradient(135deg, #f59e0b, #ea580c)'}"
															>{ad.cta}</span>
														{/if}
														<span class="truncate text-[11px] text-gray-400">
															{ad.submittedBy.email || ad.submittedBy.name || 'מפרסם ללא זיהוי'} · {timeAgo(ad.submittedAt)}
														</span>
													</span>
												</span>
												<span class="flex items-center pe-3 text-sm font-black text-rose-300" aria-hidden="true">←</span>
											</a>
										</li>
									{/each}
								</ul>
							</div>
						{/if}

						<!-- סטטיסטיקת הכניסות — פרוסה כאן, וכל הכרטיס קישור לפירוט המלא -->
						<div class="mt-3">
							<VisitorStatsCard months={data.gaMonths} updatedAt={data.gaUpdatedAt} nested href="/admin/stats" />
						</div>

						<!-- הפצות SMS (scripts/notify-*.mjs) — סופר-אדמין בלבד; מקופל, כי
						     הרשימה ארוכה ומכילה את כל הטלפונים באתר -->
						{#if role === 'super_admin' && data.smsCampaigns?.length}
							<div class="mt-3 space-y-2">
								{#each data.smsCampaigns as c (c.id)}
									<details class="group rounded-xl border border-[#3b5794] bg-[#1c2f5a]">
										<summary class="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
											<span class="text-xl" aria-hidden="true">📨</span>
											<span class="font-bold text-white">{c.title}</span>
											<span class="text-[11px] text-gray-400">{fmtDate(c.ranAt)}</span>
											<span class="ms-auto flex flex-wrap gap-1.5 text-[11px] font-bold">
												<span class="rounded-full bg-emerald-900/60 border border-emerald-500/40 px-2 py-0.5 text-emerald-200">✓ {c.totals.sent} נשלחו</span>
												{#if c.totals.failed > 0}
													<span class="rounded-full bg-rose-900/60 border border-rose-500/40 px-2 py-0.5 text-rose-200">✗ {c.totals.failed} נכשלו</span>
												{/if}
												{#if c.totals.pending > 0}
													<span class="rounded-full bg-amber-900/60 border border-amber-500/40 px-2 py-0.5 text-amber-200">⏳ {c.totals.pending} טרם</span>
												{/if}
												<span class="rounded-full bg-[#16264d] border border-[#3b5794] px-2 py-0.5 text-gray-300">{c.totals.mobiles} ניידים · {c.totals.landlines} נייחים דולגו · {c.totals.gemachim} גמ"חים</span>
											</span>
										</summary>
										<div class="border-t border-[#3b5794] px-3 py-3 space-y-3">
											{#if c.message}
												<details class="rounded-lg bg-[#16264d] border border-[#3b5794]">
													<summary class="cursor-pointer px-3 py-1.5 text-xs font-bold text-gray-300">הנוסח שנשלח{c.provider ? ` · דרך ${c.provider}` : ''}</summary>
													<pre class="whitespace-pre-wrap px-3 pb-3 text-xs leading-relaxed text-gray-200 font-sans" dir="rtl">{c.message}</pre>
												</details>
											{/if}
											<div class="max-h-80 overflow-auto rounded-lg border border-[#3b5794]">
												<table class="w-full text-xs">
													<thead class="sticky top-0 bg-[#16264d] text-gray-400">
														<tr>
															<th class="px-2 py-1.5 text-right font-bold">גמ"ח</th>
															<th class="px-2 py-1.5 text-right font-bold">נייד</th>
															<th class="px-2 py-1.5 text-right font-bold">סטטוס</th>
														</tr>
													</thead>
													<tbody>
														{#each c.recipients as r (r.to)}
															<tr class="border-t border-[#3b5794]/60">
																<td class="px-2 py-1.5 text-white">
																	{#if r.gemachId}<a href="/gemach/{r.gemachId}" class="hover:text-emerald-300">{r.name}</a>{:else}{r.name}{/if}
																</td>
																<td class="px-2 py-1.5 text-gray-300" dir="ltr">{r.to}</td>
																<td class="px-2 py-1.5">
																	{#if r.status === 'sent'}<span class="font-bold text-emerald-300">✓ נשלח</span>
																	{:else if r.status === 'failed'}<span class="font-bold text-rose-300" title={r.error ?? ''}>✗ נכשל</span>
																	{:else}<span class="font-bold text-amber-300">⏳ טרם</span>{/if}
																</td>
															</tr>
														{/each}
													</tbody>
												</table>
											</div>
										</div>
									</details>
								{/each}
							</div>
						{/if}

						<div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
							{#each tiles as tile (tile.href)}
								{@const count = tileCount(tile.href)}
								{@const alert = tileAlerts[tile.href] ?? 0}
								<a
									href={tile.href}
									class="relative flex items-center gap-3 rounded-xl border border-[#3b5794] bg-[#1c2f5a] px-3 py-2.5 transition hover:bg-[#2a4379]"
								>
									<!-- בועת "ממתין לטיפול" — בפינה, חצי מעל האריח, בצבע ובצורה
									     שונים מהטקסט כדי שתבלוט. מוצגת רק כשבאמת יש מה לאשר. -->
									{#if alert > 0}
										<span
											class="absolute -top-2 -left-2 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-black leading-none text-white shadow-lg ring-2 ring-[#16264d]"
										>
											<span class="sr-only">ממתינים לטיפול: </span>{alert}
										</span>
									{/if}
									<span class="text-xl" aria-hidden="true">{tile.icon}</span>
									<span class="min-w-0">
										<span class="block truncate text-sm font-bold text-white">{tile.title}</span>
										<!-- המונה משולב בתחילת שורת התיאור — אותו פונט, אותו צבע.
										     בתחילתה ולא בסופה, כדי שה-truncate לא יבלע אותו במסכים צרים. -->
										<span class="block truncate text-[11px] text-gray-400">{count ? `${count} · ` : ''}{tile.desc}</span>
									</span>
								</a>
							{/each}
						</div>
					</section>
				{/if}
			</div>
		{/if}
	</div>
</div>

<!-- תצוגה מקדימה צפה בריחוף על כותרת ב"הפרסומות שלי" (דסקטופ בלבד) -->
{#if hoverAd}
	<div class="pointer-events-none fixed z-40 hidden drop-shadow-2xl md:block" style="left:{hoverAd.x}px; top:{hoverAd.y}px">
		<AdCardPreview ad={hoverAd.ad} />
	</div>
{/if}
