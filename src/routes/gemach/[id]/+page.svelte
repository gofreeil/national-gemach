<script lang="ts">
    import { page } from '$app/stores';
    import GemachAvatar from '$lib/components/GemachAvatar.svelte';
    import PhoneIcon from '$lib/components/PhoneIcon.svelte';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import AdminGemachMenu from '$lib/components/AdminGemachMenu.svelte';
    import VerifiedStamp from '$lib/components/VerifiedStamp.svelte';
    import ShareGemach from '$lib/components/ShareGemach.svelte';
    import AdvertisePromo from '$lib/components/AdvertisePromo.svelte';
    import { runInterstitial, gatedNav } from '$lib/adGate';
    import { formatOpeningHoursLines, isOpenNow, toSchemaOpeningHours } from '$lib/openingHours';
    import Seo from '$lib/components/Seo.svelte';
    import { SITE_NAME, SITE_URL, SITE_LOGO, DEFAULT_OG_IMAGE, breadcrumbSchema } from '$lib/seo';
    import { categoryKeys, donateKindDef } from '$lib/gemachData';
    import { isExtremeAspect, displayedImageFit, fitStyle } from '$lib/imageFit';
    import { enhance } from '$app/forms';
    import { linkParts } from '$lib/mapLink';
    import FormFeedback from '$lib/components/FormFeedback.svelte';
    import { createForgivingForm } from '$lib/forgivingForm.svelte';
    import type { PageData, ActionData } from './$types';

    let { data, form }: { data: PageData; form: ActionData } = $props();

    // טפסים סלחניים (ראו $lib/forgivingForm.svelte): הכפתור לא נתקע גם כשהרשת נופלת, ותקלה מוצגת
    // ליד הכפתור במקום להחליף את הדף בדף שגיאה. reset:false — מה שהוקלד לא נמחק בכשל.
    const ffClaim = createForgivingForm({ id: 'claim-feedback', reset: false });
    const claiming = $derived(ffClaim.busy);

    /** הטלפון מוסתר תמיד (דסקטופ ונייד) עד לחיצה על "גלה טלפון" — הלחיצה
     *  היא נקודת מדידה (אירוע GA). כשפרסומת-הביניים פעילה מוצגת פרסומת
     *  5 שניות לפני החשיפה; אחרת נחשף מיד. */
    let phoneRevealed = $state(false);
    function revealPhone() {
        const w = window as unknown as { gtag?: (...a: unknown[]) => void };
        w.gtag?.('event', 'phone_reveal', { gemach_id: data.gemach.id, gemach_name: data.gemach.name });
        runInterstitial().then(() => (phoneRevealed = true));
    }

    /** חזרה מעריכה מוצלחת (redirect עם ?flash=updated) */
    const justUpdated = $derived($page.url.searchParams.get('flash') === 'updated');

    /** גמ"ח שזה עתה נוצר (redirect עם ?flash=created) — מציג אישור וקישור לאתר המקביל */
    const justCreated = $derived($page.url.searchParams.get('flash') === 'created');

    const gemach = $derived(data.gemach);

    /** "תרום לפעילות זו": דרך אחת שהיא קישור → פותח אותו ישירות; אחרת פותח
     *  קופסה עם כל הדרכים (ביט, הוראת קבע, העברה...). מוצג רק כשהבעלים מילא. */
    let donateOpen = $state(false);
    let inquiryOpen = $state(false);
    const ffInquiry = createForgivingForm({ id: 'inquiry-feedback', reset: false });
    const inquiryBusy = $derived(ffInquiry.busy);
    const donateOptions = $derived(gemach.donateOptions ?? []);
    const isHttp = (v: string) => /^https?:\/\//i.test(v);
    const donateDirectLink = $derived(
        donateOptions.length === 1 && isHttp(donateOptions[0].value) ? donateOptions[0].value : ''
    );
    const categoryLabel = $derived(
        data.categories.find(c => c.key === gemach.category)?.label ?? gemach.category
    );

    /** כל נושאי הגמ"ח (הראשי ראשון) — כל אחד מקשר לסינון שלו בדף הבית */
    const topicChips = $derived(
        categoryKeys(gemach).map(key => ({
            key,
            label: data.categories.find(c => c.key === key)?.label ?? key
        }))
    );

    /** הגלריה בלי תמונת הלוגו — כדי לא להציג את אותה תמונה פעמיים */
    const gallery = $derived((gemach.gallery ?? []).filter(u => u !== gemach.image));

    /** כל התמונות לתצוגה: תמונת השער ראשונה, אחריה שאר הגלריה */
    const allImages = $derived([gemach.image, ...gallery].filter(Boolean) as string[]);

    /** התמונה שנפתחה במסך מלא (null = סגור) */
    let lightbox = $state<string | null>(null);

    /** מיקום-ותקריב ידני מהטופס לתמונת השער (אם הוגדר) */
    const coverFit = $derived(displayedImageFit(gemach, allImages[0]));

    /** תמונת שער רחבה/גבוהה במיוחד ובלי מיקום ידני מוצגת בשלמותה (contain)
     *  במקום להיחתך לרצועה צרה ע"י object-cover. נמדד אחרי הטעינה; נמדד
     *  שוב בניווט לקוח בין גמ"חים (allImages מתחלף באותו קומפוננט).
     *  בחירה ידנית של המעלה גוברת על הניחוש האוטומטי — לשני הכיוונים. */
    let coverEl = $state<HTMLImageElement | null>(null);
    let autoCoverContain = $state(false);
    const measureCover = () => {
        if (allImages[0] && coverEl?.complete) autoCoverContain = isExtremeAspect(coverEl);
    };
    $effect(measureCover);

    const coverContain = $derived(coverFit ? coverFit.contain === true : autoCoverContain);

    const fullAddress = $derived(
        [gemach.address, gemach.neighborhood, gemach.city].filter(Boolean).join(', ')
    );

    /** קומה ודירה — לא נכנסים ל-fullAddress כדי לא לשבש את קישור הניווט */
    const floorLine = $derived(
        [
            gemach.floor ? `קומה ${gemach.floor}` : '',
            gemach.apartment ? `דירה ${gemach.apartment}` : '',
        ].filter(Boolean).join(' · ')
    );

    /** שעות פעילות: שורה לכל קבוצת ימים. טקסט חופשי ישן חוזר כשורה אחת. */
    const hoursLines = $derived(formatOpeningHoursLines(gemach.hours));

    /** "פתוח עכשיו" נחשב רק בדפדפן — חישוב בשרת היה נעול לשעון של השרת
     *  ומייצר אי-התאמה בהידרציה. null = אין שעות מובנות, אין מה להסיק. */
    let openNow = $state<boolean | null>(null);
    $effect(() => { openNow = isOpenNow(gemach.hours); });

    /** יש טלפון כלשהו (ראשי או נוסף) — מה שקובע אם יש בכלל מה לחשוף */
    const hasAnyPhone = $derived(Boolean(gemach.phone || gemach.phone2));
    /** טלפון לחיוג/ואטסאפ: הראשי, ואם אין — הנוסף. ספרות בלבד, עם קידומת בינלאומית לוואטסאפ */
    const callPhone = $derived(gemach.phone || gemach.phone2 || '');
    const phoneDigits = $derived(callPhone.replace(/\D/g, ''));
    const waPhone = $derived(
        phoneDigits.startsWith('0') ? `972${phoneDigits.slice(1)}` : phoneDigits
    );

    const canonical = $derived(`${SITE_URL}/gemach/${gemach.id}`);
    /** "על הגמ"ח": התיאור, ואם הבעלים כתב רק בשדה ההערות — ההערות במקומו */
    const aboutText = $derived(gemach.description || gemach.notes || '');


    /** המקום להצגה בכותרות ובתיאורים. 18 מהגמ"חים במאגר בלי עיר, וברשומות
     *  אחדות העיר ריקה והשכונה מחזיקה את שם העיר — ולכן חיבור ישיר של
     *  "ב{city}" הפיק כותרות שבורות כמו 'גמ"ח ריהוט ב | הגמ"ח הארצי'. */
    const placeName = $derived((gemach.city || gemach.neighborhood || '').trim());
    /** "ב<מקום>" רק כשיש מקום; אחרת מחרוזת ריקה שנעלמת מהמשפט */
    const inPlace = $derived(placeName ? ` ב${placeName}` : '');

    const pageTitle = $derived(`${gemach.name} — גמ"ח ${categoryLabel}${inPlace} | ${SITE_NAME}`);
    /** תיאור למנועי חיפוש: התיאור שהגמ"ח כתב, ואם אין — משפט שנבנה מהנושא,
     *  העיר והכתובת, כדי שלא ייווצרו תיאורים כפולים בין דפי גמ"ח. */
    const metaDescription = $derived(
        (aboutText
            ? `${aboutText} · גמ"ח ${categoryLabel}${inPlace}`
            : `גמ"ח ${categoryLabel}${inPlace}${gemach.address ? `, ${gemach.address}` : ''} — פרטי הגמ"ח, שעות פעילות וטלפון במאגר הגמ"חים הארצי.`
        ).slice(0, 300)
    );
    /* טיוטה מוצגת לאדמין בלבד (ראו +page.server.ts) — ולכן היא מקבלת noindex
       דרך רכיב <Seo> למטה, ולא נכנסת לאינדקס של גוגל. */

    // Schema.org — מאפשר לגוגל להציג את הגמ"ח כעסק מקומי עם כתובת, טלפון ושעות,
    // ומקשר אותו למאגר (isPartOf) ולתנועת האם (parentOrganization) כישות אחת.
    const jsonLd = $derived(JSON.stringify([
        {
            '@context': 'https://schema.org',
            '@type': 'LocalBusiness',
            '@id': `${canonical}#gemach`,
            name: gemach.name,
            alternateName: `גמ"ח ${categoryLabel}${inPlace}`,
            description: aboutText || `גמ"ח ${categoryLabel}${inPlace}`,
            url: canonical,
            telephone: callPhone || undefined,
            image: gemach.image || SITE_LOGO,
            inLanguage: 'he-IL',
            address: {
                '@type': 'PostalAddress',
                streetAddress: gemach.address || undefined,
                // בלי עיר לא מוצהר addressLocality ריק — שדה ריק ב-schema
                // נחשב נתון שגוי, ועדיף להשמיט אותו
                addressLocality: placeName || undefined,
                addressRegion: gemach.neighborhood || undefined,
                addressCountry: 'IL',
            },
            ...(placeName ? { areaServed: { '@type': 'City', name: placeName } } : {}),
            knowsAbout: [`גמ"ח ${categoryLabel}`, 'גמילות חסדים', 'השאלת ציוד'],
            ...(gemach.tags?.length ? { keywords: gemach.tags.join(', ') } : {}),
            ...(typeof gemach.lat === 'number' && typeof gemach.lng === 'number'
                ? { geo: { '@type': 'GeoCoordinates', latitude: gemach.lat, longitude: gemach.lng } }
                : {}),
            ...(toSchemaOpeningHours(gemach.hours).length > 0
                ? { openingHoursSpecification: toSchemaOpeningHours(gemach.hours) }
                : {}),
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
        },
        breadcrumbSchema([
            { name: 'דף הבית', path: '/' },
            { name: 'כל הגמ"חים', path: '/gemachim' },
            { name: gemach.name, path: `/gemach/${gemach.id}` },
        ]),
    ]).replace(/</g, '\\u003c'));
</script>

<Seo
    title={pageTitle}
    description={metaDescription}
    path={`/gemach/${gemach.id}`}
    image={gemach.image || DEFAULT_OG_IMAGE}
    noindex={gemach.status === 'draft'}
    keywords={[
        `גמ"ח ${categoryLabel}`,
        placeName ? `גמ"ח ב${placeName}` : '',
        gemach.name,
        'גמילות חסדים',
        ...(gemach.tags ?? []),
    ].filter(Boolean).join(', ')}
/>

<svelte:head>
    {@html `<script type="application/ld+json">${jsonLd}<` + `/script>`}
</svelte:head>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') lightbox = null; }} />

<article class="px-3 md:px-4 py-6 max-w-3xl mx-auto">
    <!-- ניווט עליון: כפתור חזרה + פירורי לחם, בגלולה כהה לקריאוּת על הרקע הוורוד -->
    <Breadcrumbs
        fallback="/gemachim"
        crumbs={[
            { label: 'דף הבית', href: '/' },
            { label: 'כל הגמ"חים', href: '/gemachim' },
            { label: gemach.name }
        ]}
    />

    {#if gemach.status === 'draft'}
        <div class="mb-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-200">
            📝 הגמ"ח בטיוטה — מוצג רק לך (אדמין). אפשר לפרסם אותו מתפריט הניהול ⚙️.
        </div>
    {/if}

    {#if justUpdated}
        <div class="mb-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-200">
            ✅ הגמ"ח עודכן בהצלחה
        </div>
    {/if}

    {#if justCreated}
        <div class="mb-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-4">
            <p class="text-sm font-black text-emerald-200">✅ הגמ"ח נוצר ופורסם בהצלחה!</p>
            <p class="mt-1 text-sm leading-relaxed text-emerald-100/80">
                הוא מופיע עכשיו גם באתר המקביל <span class="font-bold">קהילה בשכונה</span> — אותו גמ"ח, שתי רשתות.
            </p>
            <a href="https://community.gofreeil.com/?item={gemach.id}" target="_blank" rel="noopener noreferrer"
                class="mt-3 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90">
                🕊️ צפה בגמ"ח שלך על מפת השכונה בקהילה בשכונה
            </a>
            <AdvertisePromo />
        </div>
    {/if}

    {#if data.canEdit}
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
            <span class="text-sm font-bold text-amber-200">✨ זהו הגמ"ח שלך — אפשר לעדכן את הפרטים</span>
            <a href="/gemach/{gemach.id}/edit"
                class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-pink-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90">
                ✏️ ערוך את הגמ"ח
            </a>
        </div>
    {/if}

    <!-- תביעת בעלות: משתמש מחובר שהגמ"ח הזה שלו יכול לבקש בעלות.
         מסלול מהיר (fastClaim, גמ"ח עם נייד תקין + SMS מוגדר): קוד לטלפון
         של הגמ"ח → בעלות מיידית. אחרת (או בלי גישה למספר): אישור אדמין. -->
    {#if form?.verified}
        <div class="mb-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-200">
            🎉 הבעלות הועברה אליך! כפתור "עריכה" זמין עכשיו למעלה — הגמ"ח שלך גם באתר "קהילה בשכונה".
        </div>
    {:else if form?.claimed}
        <div class="mb-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-200">
            {form.already ? '✅ כבר יש בקשה שלך על הגמ"ח הזה — היא ממתינה לאישור.' : '✅ הבקשה נשלחה! אדמין יבדוק ויאשר, ואז תוכל לערוך את הגמ"ח.'}
        </div>
    {:else if form?.claimError}
        <div class="mb-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm font-bold text-rose-200">{form.claimError}</div>
    {:else if data.claimable && data.instantClaim}
        <!-- הגיע מהקישור החתום שנשלח לנייד שבכרטיס — בעלות מיידית בלחיצה -->
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
            <span class="text-sm font-bold text-blue-100">🤝 הגמ"ח הזה שלך? לחיצה אחת והניהול עובר אליך — בלי המתנה לאישור.</span>
            <form method="POST" action="?/claim" use:enhance={ffClaim.enhance}>
                <button type="submit" disabled={claiming}
                    class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60">
                    {claiming ? 'מעביר...' : 'כן, זה הגמ"ח שלי'}
                </button>
            </form>
        </div>
    {:else if data.claimPending}
        <div class="mb-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-200">
            ⏳ שלחת בקשת בעלות על הגמ"ח הזה — היא ממתינה לאישור אדמין.
        </div>
    {:else if data.claimable && data.fastClaim}
        <div class="mb-4 rounded-2xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
            {#if form?.codeSent}
                <p class="text-sm font-bold text-blue-100">📲 נשלח קוד בן 6 ספרות לטלפון שמסתיים ב-{data.fastPhoneTail}</p>
                {#if form?.fastError}
                    <p class="mt-1.5 text-xs font-bold text-rose-300">{form.fastError}</p>
                {/if}
                <form method="POST" action="?/claimVerify" class="mt-2.5 flex flex-wrap items-center gap-2" novalidate
                    use:enhance={ffClaim.enhance}>
                    <input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required data-label="קוד האימות"
                        placeholder="הקוד מה-SMS" dir="ltr"
                        class="w-32 rounded-xl border border-blue-500/30 bg-[#0f1c3d] px-3 py-2 text-center text-sm font-bold tracking-widest text-white placeholder:text-gray-500 focus:border-blue-400 focus:outline-none" />
                    <button type="submit" disabled={claiming}
                        class="rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60">
                        {claiming ? 'בודק...' : 'אימות וקבלת בעלות'}
                    </button>
                    <button type="submit" formaction="?/claimCode" formnovalidate disabled={claiming}
                        class="text-xs font-bold text-blue-300 hover:underline disabled:opacity-60">
                        שליחה חוזרת
                    </button>
                </form>
            {:else}
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <span class="text-sm font-bold text-blue-100">🤝 הגמ"ח הזה שלך? אם המספר שבכרטיס הוא הנייד שלך — אמת אותו בקוד SMS וקבל את הניהול מיד.</span>
                    {#if form?.fastError}
                        <span class="w-full text-xs font-bold text-rose-300">{form.fastError}</span>
                    {/if}
                    <form method="POST" action="?/claimCode" class="flex flex-wrap items-center gap-3"
                        use:enhance={ffClaim.enhance}>
                        <button type="submit" disabled={claiming}
                            class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60">
                            {claiming ? 'שולח...' : `שלחו לי קוד ב-SMS (***${data.fastPhoneTail})`}
                        </button>
                        <!-- אין גישה למספר שבכרטיס (מספר ישן/של מתנדב)? הזרימה הרגילה -->
                        <button type="submit" formaction="?/claim" formnovalidate disabled={claiming}
                            class="text-xs font-bold text-blue-300 hover:underline disabled:opacity-60">
                            אין גישה למספר הזה? שלחו בקשה ואדמין יאשר ידנית
                        </button>
                    </form>
                </div>
            {/if}
        </div>
    {:else if data.claimable}
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
            <span class="text-sm font-bold text-blue-100">🤝 הגמ"ח הזה שלך? בקש בעלות ותוכל לערוך את הפרטים בעצמך.</span>
            {#if form?.fastError}
                <span class="w-full text-xs font-bold text-rose-300">{form.fastError}</span>
            {/if}
            <form method="POST" action="?/claim" use:enhance={ffClaim.enhance}>
                <button type="submit" disabled={claiming}
                    class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60">
                    {claiming ? 'שולח...' : 'כן, זה הגמ"ח שלי'}
                </button>
            </form>
        </div>
    {:else if data.inviteLogin}
        <!-- הגיע מקישור הזמנת ה-SMS ועוד לא מחובר -->
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
            <span class="text-sm font-bold text-blue-100">🤝 הגמ"ח הזה שלך? התחבר או הירשם — והניהול עובר אליך מיד.</span>
            <a href="/login?redirect={encodeURIComponent(`/gemach/${gemach.id}`)}"
                class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2 text-sm font-bold text-white transition hover:opacity-90">
                התחברות לקבלת בעלות
            </a>
        </div>
    {/if}
    <FormFeedback ff={ffClaim} />

    <!-- כרטיס ראשי קומפקטי: גלריה מימין (תמונת השער ראשונה), כל המידע משמאלה -->
    <header class="bg-[#16264d] border border-[#3b5794] rounded-2xl p-4 md:p-5">
        <div class="flex flex-col md:flex-row md:items-start gap-4 md:gap-5">
            {#if allImages.length > 0}
                <!-- הגלריה: בעברית (RTL) הפריט הראשון יושב בצד ימין -->
                <div class="w-full md:w-64 lg:w-72 flex-shrink-0">
                    <button type="button" onclick={() => (lightbox = allImages[0])}
                        class="block w-full aspect-video md:aspect-[4/3] overflow-hidden rounded-xl border border-[#3b5794] bg-[#0f1c3d] transition-transform hover:scale-[1.01]">
                        <img bind:this={coverEl} src={allImages[0]} alt="תמונת השער של {gemach.name}" fetchpriority="high" decoding="async"
                            onload={measureCover}
                            style={coverFit ? fitStyle(coverFit) : undefined}
                            class="h-full w-full {coverContain ? 'object-contain' : 'object-cover'}" />
                    </button>
                    {#if allImages.length > 1}
                        <div class="grid grid-cols-4 gap-1.5 mt-1.5">
                            {#each allImages.slice(1) as url, i (url + i)}
                                <button type="button" onclick={() => (lightbox = url)}
                                    class="aspect-square overflow-hidden rounded-lg border border-[#3b5794] bg-[#0f1c3d] transition-transform hover:scale-[1.03]">
                                    <img src={url} alt="תמונה {i + 2} של {gemach.name}" loading="lazy" decoding="async"
                                        class="h-full w-full object-cover" />
                                </button>
                            {/each}
                        </div>
                    {/if}
                </div>
            {/if}

            <div class="flex-1 min-w-0">
                <div class="flex items-start gap-3">
                    {#if allImages.length === 0}
                        <!-- אין תמונות — האווטאר (אימוג'י/לוגו) מחליף את תמונת השער -->
                        <div class="flex-shrink-0 text-4xl">
                            <GemachAvatar {gemach} categories={data.categories} />
                        </div>
                    {/if}
                    <div class="flex-1 min-w-0">
                        <div class="flex items-start justify-between gap-3">
                            <h1 class="text-xl md:text-2xl font-black text-white leading-tight">{gemach.name}</h1>
                            <div class="flex flex-shrink-0 items-center gap-2.5">
                                {#if gemach.verified}<VerifiedStamp size="md" />{/if}
                                <AdminGemachMenu {gemach} redirectOnDelete="/gemachim" />
                            </div>
                        </div>
                        <div class="flex items-center gap-2 mt-1.5 flex-wrap">
                            {#each topicChips as topic (topic.key)}
                                <a href="/?category={topic.key}"
                                    class="text-xs bg-blue-900/50 text-blue-300 px-2.5 py-1 rounded-full border border-blue-500/30 hover:bg-blue-900/80 transition-colors">
                                    {topic.label}
                                </a>
                            {/each}
                            {#if fullAddress || placeName}
                                <span class="text-xs text-gray-400">📍 {fullAddress || placeName}</span>
                            {/if}
                            {#if data.pinned}
                                <span class="text-xs text-amber-300" aria-label="גמ&quot;ח נעוץ בדף הבית">📌 נעוץ</span>
                            {/if}
                        </div>
                    </div>
                </div>

                {#if aboutText}
                    <p class="text-sm md:text-[15px] text-gray-200 leading-relaxed mt-3 whitespace-pre-line">{aboutText}</p>
                {/if}
                {#if gemach.notes && gemach.description}
                    <p class="text-sm text-gray-400 mt-2">{gemach.notes}</p>
                {/if}

                <!-- פעולות -->
                <div class="flex flex-wrap gap-2 mt-3.5">
                    {#if callPhone}
                        {#if phoneRevealed}
                            <a href="tel:{callPhone}"
                                class="inline-flex items-center gap-2 rounded-xl bg-green-600 hover:bg-green-500 px-4 py-2 text-sm font-bold text-white transition-colors">
                                <PhoneIcon class="h-4 w-4 text-green-200" /> התקשר
                            </a>
                            <a href="https://wa.me/{waPhone}" target="_blank" rel="noopener noreferrer"
                                class="inline-flex items-center gap-2 rounded-xl bg-[#1c2f5a] hover:bg-[#2a4379] px-4 py-2 text-sm font-bold text-white transition-colors">
                                💬 וואטסאפ
                            </a>
                        {:else}
                            <!-- הטלפון מוסתר עד לצפייה בפרסומת קצרה -->
                            <button type="button" onclick={revealPhone}
                                class="inline-flex items-center gap-2 rounded-xl bg-green-600 hover:bg-green-500 px-4 py-2 text-sm font-bold text-white transition-colors">
                                <PhoneIcon class="h-4 w-4 text-green-200" /> גלה טלפון
                            </button>
                        {/if}
                    {/if}
                    {#if fullAddress}
                        <a href="https://waze.com/ul?q={encodeURIComponent(fullAddress)}" target="_blank" rel="noopener noreferrer"
                            class="inline-flex items-center gap-2 rounded-xl bg-[#1c2f5a] hover:bg-[#2a4379] px-4 py-2 text-sm font-bold text-white transition-colors">
                            🧭 ניווט
                        </a>
                    {/if}
                    {#if gemach.link}
                        <a href={gemach.link} target="_blank" rel="noopener noreferrer"
                            class="inline-flex items-center gap-2 rounded-xl bg-[#1c2f5a] hover:bg-[#2a4379] px-4 py-2 text-sm font-bold text-white transition-colors">
                            🔗 לאתר הגמ"ח
                        </a>
                    {/if}
                    {#if donateDirectLink}
                        <a href={donateDirectLink} target="_blank" rel="noopener noreferrer"
                            class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-bold text-white transition-colors">
                            💝 תרום לפעילות זו
                        </a>
                    {:else if donateOptions.length > 0}
                        <button type="button" onclick={() => (donateOpen = !donateOpen)} aria-expanded={donateOpen}
                            class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-bold text-white transition-colors">
                            💝 תרום לפעילות זו
                        </button>
                    {/if}
                    {#if data.canInquire}
                        <button type="button" onclick={() => (inquiryOpen = !inquiryOpen)} aria-expanded={inquiryOpen}
                            class="inline-flex items-center gap-2 rounded-xl bg-[#1c2f5a] hover:bg-[#2a4379] px-4 py-2 text-sm font-bold text-white transition-colors">
                            ✉️ שלחו הודעה לגמ"ח
                        </button>
                    {/if}
                    <ShareGemach {gemach} {categoryLabel} place={placeName} />
                </div>

                <!-- הודעה לבעלים — יוצאת ב-SMS לנייד שבכרטיס, רק אם הבעלים בחר בזה -->
                {#if data.canInquire && (inquiryOpen || form?.inquirySent || form?.inquiryError)}
                    <div class="mt-3 rounded-xl border border-[#3b5794] bg-[#16264d] p-4 text-sm">
                        {#if form?.inquirySent}
                            <p class="font-bold text-emerald-200">✅ ההודעה נשלחה לבעלי הגמ"ח. הם יחזרו אליכם לטלפון שהשארתם.</p>
                        {:else}
                            <form method="POST" action="?/inquire" class="grid grid-cols-1 sm:grid-cols-2 gap-2" novalidate
                                use:enhance={ffInquiry.enhance}>
                                <input name="inq_name" maxlength="40" placeholder="השם שלכם (לא חובה)" aria-label="השם שלכם"
                                    class="rounded-xl border border-[#3b5794] bg-[#1e293b] px-3 py-2 text-white placeholder-gray-400 focus:border-purple-500 focus:outline-none" />
                                <input name="inq_phone" required inputmode="tel" dir="ltr" placeholder="טלפון לחזרה" aria-label="טלפון לחזרה"
                                    class="rounded-xl border border-[#3b5794] bg-[#1e293b] px-3 py-2 text-right text-white placeholder-gray-400 focus:border-purple-500 focus:outline-none" />
                                <textarea name="inq_message" required rows="3" maxlength="300" placeholder="מה תרצו לשאול או לבקש?" aria-label="ההודעה"
                                    class="sm:col-span-2 rounded-xl border border-[#3b5794] bg-[#1e293b] px-3 py-2 text-white placeholder-gray-400 focus:border-purple-500 focus:outline-none"></textarea>
                                <!-- מלכודת לבוטים: מוסתר מבני אדם -->
                                <input name="inq_website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hidden" />
                                <div class="sm:col-span-2 flex flex-wrap items-center gap-3">
                                    <div class="w-full empty:hidden"><FormFeedback ff={ffInquiry} /></div>
                                    <button type="submit" disabled={inquiryBusy}
                                        class="rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 px-4 py-2 font-bold text-white transition-colors">
                                        {inquiryBusy ? 'שולח…' : 'שליחה'}
                                    </button>
                                    {#if form?.inquiryError}
                                        <span class="font-bold text-rose-300">{form.inquiryError}</span>
                                    {/if}
                                </div>
                            </form>
                        {/if}
                    </div>
                {/if}

                {#if donateOpen && donateOptions.length > 0}
                    <div class="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-4 text-sm">
                        <div class="font-black text-emerald-200 mb-2">💝 תרומה לפעילות הגמ"ח — בחרו דרך</div>
                        <ul class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {#each donateOptions as o, i (i)}
                                {@const def = donateKindDef(o.kind)}
                                <li class="rounded-xl bg-[#16264d] border border-[#3b5794] px-3.5 py-2.5">
                                    <div class="text-xs font-bold text-emerald-200 mb-0.5">{def.icon} {def.label}</div>
                                    {#if isHttp(o.value)}
                                        <a href={o.value} target="_blank" rel="noopener noreferrer" dir="ltr"
                                            class="block text-right text-white font-bold underline decoration-emerald-400/60 hover:text-emerald-200 break-all">{o.value.replace(/^https?:\/\/(www\.)?/i, '')}</a>
                                    {:else if o.kind === 'bit' || o.kind === 'paybox'}
                                        <span class="block text-right text-white font-bold" dir="ltr">{o.value}</span>
                                    {:else}
                                        <p class="text-white font-bold whitespace-pre-line leading-relaxed" dir="auto">{o.value}</p>
                                    {/if}
                                </li>
                            {/each}
                        </ul>
                    </div>
                {/if}

                <!-- פרטים — שורות קומפקטיות במקום כרטיס נפרד -->
                <dl class="mt-3.5 pt-3.5 border-t border-[#3b5794] grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
                    {#if gemach.contact}
                        <div class="flex gap-1.5">
                            <dt class="text-gray-400 flex-shrink-0">איש קשר:</dt>
                            {#if phoneRevealed || !hasAnyPhone}
                                <dd class="text-white font-bold">{gemach.contact}</dd>
                            {:else}
                                <!-- איש הקשר נחשף יחד עם הטלפון — אותה לחיצה, אותה פרסומת -->
                                <dd>
                                    <button type="button" onclick={revealPhone}
                                        class="inline-flex items-center gap-1.5 font-bold text-green-400 hover:text-green-300 transition-colors">
                                        👤 גלה איש קשר
                                    </button>
                                </dd>
                            {/if}
                        </div>
                    {/if}
                    {#if gemach.phone}
                        <div class="flex gap-1.5">
                            <dt class="text-gray-400 flex-shrink-0">טלפון:</dt>
                            {#if phoneRevealed}
                                <dd class="text-white font-bold" dir="ltr">{gemach.phone}</dd>
                            {:else}
                                <dd>
                                    <button type="button" onclick={revealPhone}
                                        class="inline-flex items-center gap-1.5 font-bold text-green-400 hover:text-green-300 transition-colors">
                                        <PhoneIcon class="h-4 w-4" /> גלה טלפון
                                    </button>
                                </dd>
                            {/if}
                        </div>
                    {/if}
                    {#if gemach.contact2}
                        <div class="flex gap-1.5">
                            <dt class="text-gray-400 flex-shrink-0">איש קשר נוסף:</dt>
                            {#if phoneRevealed || !hasAnyPhone}
                                <dd class="text-white font-bold">{gemach.contact2}</dd>
                            {:else}
                                <dd>
                                    <button type="button" onclick={revealPhone}
                                        class="inline-flex items-center gap-1.5 font-bold text-green-400 hover:text-green-300 transition-colors">
                                        👤 גלה איש קשר
                                    </button>
                                </dd>
                            {/if}
                        </div>
                    {/if}
                    {#if gemach.phone2}
                        <div class="flex gap-1.5">
                            <dt class="text-gray-400 flex-shrink-0">טלפון נוסף:</dt>
                            {#if phoneRevealed}
                                <!-- קישור ולא טקסט: לטלפון הנוסף אין כפתור "התקשר" משלו -->
                                <dd><a href="tel:{gemach.phone2}" dir="ltr"
                                    class="text-white font-bold hover:text-green-300 transition-colors">{gemach.phone2}</a></dd>
                            {:else}
                                <dd>
                                    <button type="button" onclick={revealPhone}
                                        class="inline-flex items-center gap-1.5 font-bold text-green-400 hover:text-green-300 transition-colors">
                                        <PhoneIcon class="h-4 w-4" /> גלה טלפון
                                    </button>
                                </dd>
                            {/if}
                        </div>
                    {/if}
                    {#if hoursLines.length > 0}
                        <div class="flex gap-1.5">
                            <dt class="text-gray-400 flex-shrink-0">שעות פעילות:</dt>
                            <dd class="text-white font-bold">
                                {#each hoursLines as line (line)}
                                    <span class="block">{line}</span>
                                {/each}
                                {#if openNow !== null}
                                    <span class="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold {openNow
                                        ? 'bg-green-500/15 text-green-300'
                                        : 'bg-gray-500/15 text-gray-400'}">
                                        {openNow ? '● פתוח עכשיו' : '● סגור עכשיו'}
                                    </span>
                                {/if}
                            </dd>
                        </div>
                    {/if}
                    {#if fullAddress}
                        <div class="flex gap-1.5"><dt class="text-gray-400 flex-shrink-0">כתובת:</dt><dd class="text-white font-bold">{fullAddress}</dd></div>
                    {/if}
                    {#if gemach.hideAddress}
                        <!-- הבעלים ביקש להסתיר את הכתובת — הרחוב/קומה/דירה כבר נמחקו בשרת (withoutHiddenAddress) -->
                        <div class="flex gap-1.5 sm:col-span-2"><dt class="text-gray-400 flex-shrink-0">כתובת:</dt><dd class="text-gray-300">נמסרת בפנייה לגמ"ח</dd></div>
                    {/if}
                    {#if floorLine}
                        <div class="flex gap-1.5"><dt class="text-gray-400 flex-shrink-0">קומה ודירה:</dt><dd class="text-white font-bold">{floorLine}</dd></div>
                    {/if}
                    {#if gemach.arrivalNotes}
                        <div class="flex gap-1.5 sm:col-span-2">
                            <dt class="text-gray-400 flex-shrink-0">הוראות הגעה:</dt>
                            <dd class="min-w-0 break-words text-white font-bold">
                                {#each linkParts(gemach.arrivalNotes) as part, i (i)}
                                    {#if part.href}
                                        <a href={part.href} target="_blank" rel="noopener noreferrer"
                                            class="text-blue-300 underline decoration-blue-400/60 hover:text-blue-200 break-all">{part.text}</a>
                                    {:else}{part.text}{/if}
                                {/each}
                            </dd>
                        </div>
                    {/if}
                </dl>

                {#if gemach.tags.length > 0}
                    <div class="flex flex-wrap gap-1.5 mt-3">
                        {#each gemach.tags as tag (tag)}
                            <span class="text-xs bg-[#1c2f5a] text-gray-300 px-2 py-1 rounded-full">{tag}</span>
                        {/each}
                    </div>
                {/if}
            </div>
        </div>
    </header>

    <!-- גמ"חים נוספים -->
    {#if data.related.length > 0}
        <section class="mt-4">
            <h2 class="font-black text-white mb-3 px-1">גמ"חים נוספים</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {#each data.related as g (g.id)}
                    <a href="/gemach/{g.id}" onclick={(e) => gatedNav(e, `/gemach/${g.id}`)}
                        class="flex items-start gap-3 bg-[#16264d] border border-[#3b5794] rounded-xl p-4 hover:bg-[#1e3260] hover:border-[#4c6cb0] transition-all">
                        <div class="flex-shrink-0 text-2xl"><GemachAvatar gemach={g} categories={data.categories} /></div>
                        <div class="min-w-0">
                            <h3 class="font-bold text-white text-sm leading-tight">{g.name}</h3>
                            <p class="text-xs text-gray-400 mt-0.5">📍 {g.city}</p>
                        </div>
                    </a>
                {/each}
            </div>
        </section>
    {/if}

    <div class="mt-6 text-center">
        <!-- גלולה כהה — טקסט אפור ישירות על הרקע הוורוד אינו קריא -->
        <a href="/gemachim" class="inline-block rounded-full border border-[#3b5794] bg-[#1c2f5a] px-4 py-2 text-sm font-bold text-gray-100 shadow-md hover:bg-[#2a4379] hover:text-white transition-colors">→ חזרה לכל הגמ"חים</a>
    </div>
</article>

<!-- תצוגת תמונה במסך מלא -->
{#if lightbox}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        role="dialog" aria-modal="true" aria-label="תצוגת תמונה" tabindex="-1" onclick={() => (lightbox = null)}>
        <img src={lightbox} alt="תמונה של {gemach.name} בתצוגה מוגדלת" decoding="async" class="max-h-full max-w-full rounded-xl object-contain" />
        <button type="button" onclick={() => (lightbox = null)}
            class="absolute top-4 left-4 rounded-full bg-white/10 hover:bg-white/20 px-4 py-2 font-bold text-white transition-colors">
            ✕ סגור
        </button>
    </div>
{/if}
