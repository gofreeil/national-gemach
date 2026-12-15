<script lang="ts">
    import { onMount } from "svelte";
    import { _ } from "svelte-i18n";
    import { adSlots, loadApprovedAds } from "$lib/adSlots";
    import { markAdSeen, trackAdClick } from "$lib/adTrack";
    import { adImgFit, parseAdImageFit } from "$lib/adImageFit";
    import {
        parseAdStyle, legacyAdStyle, adStyleVars, logoAnchorClass, logoFreeStyle, logoBgStyle, logoSizeStyle, titleSizeStyle, hoverLogoStyle, logoCornerSide,
        type AdStyle,
    } from "$lib/adStyle";
    import { adGradientPaint } from "$lib/adGradient";
    import { logoClearance } from "$lib/logoClearance";
    import type { ApprovedAd } from "$lib/adSlots";

    // הכרטיס הזה הוא העתק של הכרטיס בטור הימני של "קהילה בשכונה" - אותן
    // מידות, צורות, צבעים ושכבות - כדי שפרסומת שהופצה משם תיראה כאן
    // בדיוק אותו דבר, בלי שום התאמה. ספציפי לאתר הזה נשארים רק: טעינת
    // הלוח מ-adSlots, ספירת חשיפות/קליקים, שלד הטעינה וקישור המשבצת הפנויה.

    // העיצוב שהמפרסם קבע בבילדר הוא מה שמוצג כאן — אותו מודול משותף
    // (adStyle.ts) מנרמל אותו בשני הצדדים. מודעה שנשלחה לפני שהעיצוב
    // נשמר מקבלת את הכלל הישן (כותרת ארוכה ← לוגו מעל רצועת ה-CTA),
    // כדי שמודעות שכבר רצות על האתר לא ישנו את מראן.
    function styleOf(ad: ApprovedAd): AdStyle {
        return parseAdStyle(ad.adStyle) ?? legacyAdStyle(ad.title);
    }

    const PER_GROUP = 4;     // כמה מקומות (מודעות ופנויים) נראים בו-זמנית
    const VIEW_MS = 7000;    // כמה זמן כל קבוצה נשארת על המסך — חצי מהקצב הישן (14 ש׳)

    let currentGroup = $state(0);

    let slots = $derived($adSlots);

    // עד xl הטור הימני מוסתר. כשיש פרסומת אמיתית זה היה מעלים אותה ממסכי lg,
    // ולכן במקרה כזה הטור נפתח כבר מ-lg (כמו טור הפרסומות והשותפים שממול).
    let visibilityClass = $derived(
        slots.some((s) => s.kind === "real") ? "hidden lg:block" : "hidden xl:block",
    );

    // לוח 16 המקומות בסדר מספרי, בקבוצות עוקבות של 4 (1-4, 5-8, 9-12, 13-16):
    // מודעה שנקבעה למקום 5 מופיעה עם קבוצת 5-8, בין 6 ל-8. כל הכרטיסים
    // מתחלפים בסבב כרגיל — מודעות ומשבצות פנויות יחד, בלי הצמדת מודעות
    // לראש הטור ובלי תקרת החלפות שהייתה עוצרת את הסבב על קבוצה אחת.
    let groupCount = $derived(Math.max(1, Math.ceil(slots.length / PER_GROUP)));
    // שינוי במספר הקבוצות תוך כדי סבב (למשל אישור מודעה) לא משאיר את
    // הטור ריק עד לסיבוב הבא
    let safeGroup = $derived(currentGroup % groupCount);
    // כל הקבוצות מרונדרות זו על גבי זו ורק הפעילה נראית, כך שההחלפה
    // היא מיזוג עדין (crossfade) ולא החלפת תוכן מול העין.
    let groups = $derived(
        Array.from({ length: groupCount }, (_, g) =>
            slots.slice(g * PER_GROUP, (g + 1) * PER_GROUP),
        ),
    );
    // הקבוצה הנראית כרגע — משמשת את ספירת החשיפות שלמטה
    let displayedAds = $derived(groups[safeGroup] ?? []);

    // כל מודעה שנכנסת לקבוצה המוצגת נספרת כחשיפה (פעם אחת לכל ביקור)
    $effect(() => {
        for (const item of displayedAds) {
            if (item.kind === 'real') markAdSeen(item.ad.id);
        }
    });

    onMount(() => {
        loadApprovedAds();
        // ההחלפה עצמה היא מיזוג שקיפות (crossfade) שקורה כולו ב-CSS —
        // כאן רק מקדמים את מספר הקבוצה, בלי מכונת מצבים של דעיכה.
        // הסבב רץ כל עוד הדף פתוח: גם המודעות בתשלום מתחלפות בו, ולכן
        // עצירה הייתה מקבעת קבוצה אחת ומסתירה לצמיתות את המודעות שבאחרות.
        const interval = setInterval(() => {
            if (groupCount <= 1) return;
            currentGroup = (currentGroup + 1) % groupCount;
        }, VIEW_MS);

        return () => clearInterval(interval);
    });
</script>

<!-- RightAdBanner.svelte -->
<aside
    aria-label={$_('components.rb_ads_aria')}
    class="{visibilityClass} w-36 flex-shrink-0 sticky top-4 h-fit pb-8 text-center"
>
    <h4
        class="text-xs font-bold text-amber-400 uppercase tracking-widest mb-2 px-2"
    >
        {$_('components.rb_marketing_content')}
    </h4>
    <!-- כל הקבוצות שוכבות זו על זו באותו תא grid; ההחלפה היא מיזוג
         שקיפות איטי בין השכבות — בלי רגע ריק ובלי קפיצות תוכן. -->
    <div class="ads-stage">
        {#each groups as grp, gi}
        <div class="space-y-3 ads-group" class:active={gi === safeGroup}>
        {#each grp as item}
            {#if item.kind === 'real'}
                {@const ad = item.ad}
                {@const st = styleOf(ad)}
                {@const cornerSide = logoCornerSide(st, Boolean(ad.logo))}
                {@const band = adGradientPaint(ad.gradient, 'br')}
                {@const strip = adGradientPaint(ad.gradient, 'r')}
                {#if st.readyMade}
                <!-- פרסומת מוכנה: התמונה שהמפרסם עיצב בעצמו, כמו שהיא. 3:10 =
                     ‏144×480, המידות שהבילדר מבקש (READY_MADE_DESKTOP). contain:
                     קובץ ביחס אחר מקבל פסים כהים ולא נחתך לו הטקסט. -->
                <a
                    href="/ads/{ad.id}"
                    onclick={() => trackAdClick(ad.id)}
                    aria-label={ad.title}
                    class="relative block aspect-[3/10] w-full overflow-hidden rounded-lg bg-gray-900 shadow-lg transition-transform hover:scale-105"
                >
                    <img
                        src={ad.mainImage}
                        alt={ad.title}
                        loading="lazy"
                        decoding="async"
                        class="h-full w-full object-contain"
                    />
                </a>
                {:else}
                <!-- מודעה אמיתית מהבילדר — קליק מוביל לדף הנחיתה המקומי -->
                <a
                    href="/ads/{ad.id}"
                    onclick={() => trackAdClick(ad.id)}
                    aria-label="{ad.title} – {ad.subtitle}"
                    class="block overflow-hidden rounded-lg shadow-lg transition-transform hover:scale-105 group relative"
                    style={adStyleVars(st)}
                >
                    <!-- aspect-[144/450] = בדיוק היחס שהבילדר מציג בתצוגה החיה
                         (live-demo-img-wrap). המפרסם מכוון שם מיקום וזום על מסגרת
                         צרה וגבוהה, ולכן חייבים לשמור את אותו יחס - אחרת החיתוך
                         שהוא בחר נשבר. -->
                    <!-- הכותרת ותת-הכותרת עוקפות את הלוגו בכל מיקום שלו (logoClearance) -->
                    <div class="relative overflow-hidden w-full aspect-[144/450]" use:logoClearance={ad}>
                        <div class="absolute inset-0 overflow-hidden">
                            <!-- המיקום/זום שנבחרו בבילדר מוחלים גם כאן — הדמו הוא מה שרואים -->
                            <img
                                src={ad.mainImage}
                                alt={ad.title}
                                loading="lazy"
                                decoding="async"
                                class="w-full h-full object-cover transition-opacity duration-[1500ms] group-hover:opacity-0"
                                use:adImgFit={parseAdImageFit(ad.mainImageFit)}
                            />
                        </div>
                        <!-- כותרת, רצועה אלכסונית, תת-כותרת ולוגו - אותן שכבות בדיוק
                             של התצוגה החיה בבילדר. -->
                        <div
                            class="promo-diag {band.cls} transition-opacity duration-[1500ms] group-hover:opacity-0"
                            style={band.style}
                        ></div>
                        <div
                            class="promo-title-top transition-opacity duration-[1500ms] group-hover:opacity-0"
                            class:has-corner-logo-right={cornerSide === 'right'}
                            class:has-corner-logo-left={cornerSide === 'left'}
                            style="transform: translateY({st.titleOffsetY}px);"
                        >
                            <h3 class="promo-title" style="color: {st.titleColor};{titleSizeStyle(st.titleFontSize)}"><span class="logo-avoid" aria-hidden="true"></span>{ad.title}</h3>
                        </div>
                        {#if ad.subtitle}
                            <div class="promo-sub-wrap transition-opacity duration-[1500ms] group-hover:opacity-0">
                                <p class="promo-sub"><span class="logo-avoid" data-anchor="bottom" aria-hidden="true"></span>{ad.subtitle}</p>
                            </div>
                        {/if}
                        {#if ad.logo}
                            <img
                                src={ad.logo}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                data-ad-logo
                                class="promo-logo {logoAnchorClass(st, 'promo')} {st.logoShape === 'circle' ? 'promo-logo-circle' : ''}
                                       transition-opacity duration-[1500ms] group-hover:opacity-0"
                                style={logoFreeStyle(st) + logoBgStyle(st.logoBg) + logoSizeStyle(st.logoSize)}
                            />
                        {/if}
                        <div
                            class="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-[1500ms] flex items-center justify-center bg-black/60 backdrop-blur-sm"
                        >
                            <div class="relative z-10 text-center px-3">
                                <h3 class="text-white font-bold text-sm mb-1">{ad.title}</h3>
                                <p class="text-gray-200 text-xs">{ad.subtitle}</p>
                            </div>
                            {#if ad.logo && st.hoverLogo}
                                <img src={ad.logo} alt="" class="bg-white p-[3px] shadow-md" style={hoverLogoStyle(st, logoBgStyle(st.logoBg))} />
                            {/if}
                        </div>
                    </div>
                    <!-- כרטיס מוצר מהחנות - בלי רצועת המחיר ("₪.. · לצפייה בחנות").
                         גם פרסומת שטקסט הכפתור שלה נמחק מוצגת בלי רצועה -->
                    {#if !ad.shop && ad.cta}
                    <div class="relative group/cta {strip.cls} p-2.5 text-center" style={strip.style}>
                        <p class="text-white font-bold text-xs leading-tight">{ad.cta || ad.title}</p>
                        {#if ad.hover}
                            <!-- pre-line + w-max: משפט בשורה אחת נשאר בשורה אחת, אבל ירידות שורה
                                 שהמפרסם הקליד נשמרות, וטקסט ארוך נגמר ב-max-w במקום לגלוש -->
                            <span class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/cta:block
                                         bg-gray-900 text-white text-xs font-bold rounded-lg px-3 py-1.5
                                         whitespace-pre-line w-max max-w-[15rem] text-center
                                         border border-white/10 shadow-xl pointer-events-none z-50">
                                {ad.hover}
                            </span>
                        {/if}
                    </div>
                    {/if}
                </a>
                {/if}
            {:else if item.kind === 'pending'}
                <!-- שלד בזמן הטעינה הראשונה — ניטרלי, בלי "מקום פרסום זה"
                     ובלי מספור, כדי שהטור לא ייראה פנוי לרגע ואז יקפוץ -->
                <div
                    class="h-[490px] rounded-2xl border border-white/10 bg-white/5 animate-pulse"
                    aria-hidden="true"
                ></div>
            {:else}
                {@const ad = item.slot}
                <!-- משבצת פנויה — כל הבאנר הוא קישור לדף הפרסום, לא רק כפתור "לפרטים" -->
                <a
                    href={ad.href}
                    aria-label="מקום פרסום פנוי — לחצו לפרטים על פרסום באתר"
                    class="h-[490px] flex flex-col items-center justify-center rounded-2xl border-2 border-dashed {ad.borderColor} {ad.bgColor} p-3 text-center transition-all {ad.hoverBorder} {ad.hoverBg} group duration-700 relative overflow-hidden"
                >
                    <!-- מספר המקום הפנוי - בדיוק המספרים שלא נתפסו ע"י פרסומות -->
                    <div
                        class="absolute top-3 right-3 text-sm font-black text-white/60 bg-white/10 px-3 py-1 rounded-full border border-white/5 backdrop-blur-sm shadow-sm"
                    >
                        {item.no}
                    </div>

                    <div
                        class="flex flex-col items-center justify-between h-full py-6 relative overflow-hidden w-full"
                    >
                        <div
                            class="text-3xl mt-4 z-10 transition-transform group-hover:scale-125 duration-300"
                        >
                            📢
                        </div>

                        <div
                            class="absolute inset-0 flex items-center justify-center pointer-events-none"
                        >
                            <div
                                class="-rotate-90 flex items-center gap-3 whitespace-nowrap transform origin-center"
                            >
                                <span
                                    class="text-2xl font-black {ad.textColor} {ad.hoverText} tracking-wider drop-shadow-sm"
                                >
                                    {$_('components.rb_this_ad_space')}
                                </span>
                                <span
                                    class="text-base font-bold {ad.textColor} {ad.hoverText} opacity-90 drop-shadow-sm"
                                >
                                    {$_('components.rb_could_be_yours')}
                                </span>
                            </div>
                        </div>

                        <span
                            class="mb-4 z-10 rounded-full {ad.buttonColor} px-5 py-2 text-sm font-bold text-white shadow-xl transition-transform hover:scale-105"
                        >
                            {$_('components.rb_details')}
                        </span>
                    </div>
                </a>
            {/if}
        {/each}
        </div>
        {/each}
    </div>
</aside>

<style>
    /* מעבר עדין בין קבוצות הלוח: כל הקבוצות שוכבות זו על זו באותו תא
       grid, וההחלפה היא מיזוג שקיפות איטי (crossfade) - הקבוצה הנכנסת
       מופיעה בהדרגה בזמן שהיוצאת נמוגה. אין רגע שבו הטור ריק, אין הבזק
       ואין שום תזוזה. ה-visibility של השכבה היוצאת מתעכב עד סוף המיזוג
       כדי שתדעך עד הסוף, ורק אז תצא מהמסמך הנגיש ומהפוקוס. */
    .ads-stage {
        display: grid;
    }
    .ads-group {
        grid-area: 1 / 1;
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transition:
            opacity 1800ms ease-in-out,
            visibility 0s linear 1800ms;
    }
    .ads-group.active {
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
        transition: opacity 1800ms ease-in-out;
    }
    @media (prefers-reduced-motion: reduce) {
        .ads-group,
        .ads-group.active {
            transition: none;
        }
    }

    /* ============================================================
       שכבות המודעה — העתק מדויק של הכרטיס בטור הימני של "קהילה בשכונה"
       ושל התצוגה החיה בבילדר (.pro-diag / .pro-title-top / .pro-sub / .ad-logo).
       המשתנים --diag-top-* ו---sub-* מגיעים מהעיצוב ששמור עם המודעה עצמה
       (adStyleVars), ולכן לכל מודעה רצועה וטיפוגרפיה משלה - בדיוק כפי
       שהמפרסם כיוון.
       שמות המחלקות מתחילים ב-promo ולא ב-ad בכוונה: EasyList מכילה כלל
       קוסמטי גנרי `##.ad-title` שמסתיר כל אלמנט עם המחלקה הזאת בכל אתר.
       ============================================================ */
    .promo-title-top {
        position: absolute;
        inset-inline: 0;
        top: 0;
        z-index: 5;
        padding: 0.55rem 0.7rem 0.85rem;
        text-align: center;
        background: linear-gradient(
            180deg,
            rgba(0, 0, 0, 0.78) 0%,
            rgba(0, 0, 0, 0.45) 55%,
            rgba(0, 0, 0, 0) 100%
        );
        pointer-events: none;
    }
    /* לוגו בפינה העליונה יושב באותו גובה של הכותרת. בלי שמירת המקום הזאת
       הוא היה מכסה את המילה האחרונה - המשבצת רחבה 144px בלבד.
       padding פיזי ולא inset-inline: הדף כולו RTL, והקצה הלוגי הפוך
       לצד שבו הלוגו באמת נמצא. אותם כללים בדיוק קיימים בבילדר. */
    .promo-title-top.has-corner-logo-right {
        padding-right: 46px;
    }
    .promo-title-top.has-corner-logo-left {
        padding-left: 46px;
    }

    /* הרצועה האלכסונית שמתחת לתמונה - אותו clip-path של .pro-diag בבילדר */
    .promo-diag {
        position: absolute;
        inset: 0;
        clip-path: polygon(
            0 var(--diag-top-left, 88%),
            100% var(--diag-top-right, 78%),
            100% 100%,
            0 100%
        );
        opacity: 0.96;
        pointer-events: none;
    }
    /* פס הברק הלבן שחוצה את האלכסון */
    .promo-diag::after {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(
            125deg,
            transparent 30%,
            rgba(255, 255, 255, 0.18) 45%,
            transparent 60%
        );
        pointer-events: none;
    }
    /* גודל/רווח/יישור מגיעים מ-adStyleVars — מה שהמפרסם כיוון בשלב 5.
       ה-fallback הוא ברירת המחדל של הבילדר. */
    .promo-sub-wrap {
        position: absolute;
        inset-inline: 0;
        bottom: 0;
        z-index: 4;
        padding: 0.55rem 0.7rem 1.1rem;
        text-align: var(--sub-align, right);
        pointer-events: none;
    }
    .promo-sub {
        margin: 0;
        color: rgba(255, 255, 255, 0.95);
        font-weight: 600;
        font-size: var(--sub-size, 0.88rem);
        line-height: var(--sub-lh, 1.3);
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
    }
    /* משולש בלתי-נראה שגורם לשורה הראשונה להתקצר לפי שיפוע האלכסון.
       כשהלוגו בצד שמאל, logoClearance מחליף אותו ב-float משולב ומכבה
       אותו דרך --logo-avoid-tri. */
    .promo-sub::before {
        content: "";
        display: var(--logo-avoid-tri, block);
        float: left;
        width: 28%;
        height: 1.35em;
        shape-outside: polygon(0 0, 100% 0, 0 100%);
    }
    .promo-title {
        margin: 0;
        color: white;
        font-weight: 900;
        font-size: 1.15rem;
        line-height: 1.15;
        letter-spacing: 0.005em;
        text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85), 0 1px 2px rgba(0, 0, 0, 0.95);
    }
    /* ה-float שגורם לטקסט לעקוף את הלוגו - מוצג ומוצב רק ע"י logoClearance */
    .logo-avoid {
        display: none;
    }
    .promo-logo {
        position: absolute;
        z-index: 6;
        width: 36px;
        height: 36px;
        border-radius: 6px;
        background: white;
        padding: 3px;
        object-fit: contain;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
    }
    /* right/left פיזיים - כמו בבילדר. עם inset-inline-end הלוגו קפץ לצד
       שמאל, כי הדף RTL והקצה הלוגי שם הוא שמאל. */
    .promo-logo-right {
        top: 6px;
        right: 6px;
        left: auto;
    }
    .promo-logo-left {
        top: 6px;
        left: 6px;
        right: auto;
    }
    /* עוגן "מעל ה-CTA": הלוגו רוכב על הפינה הימנית של הרצועה האלכסונית,
       מרכזו על --diag-top-right (18px = חצי מגובה הלוגו) */
    .promo-logo-cta {
        top: auto;
        bottom: calc(100% - var(--diag-top-right, 78%) - 18px);
        right: 6px;
        left: auto;
    }
    /* מיקום חופשי שהמפרסם גרר: הנקודה המדויקת מגיעה ב-style inline */
    .promo-logo-free {
        top: auto;
        bottom: auto;
        right: auto;
        left: auto;
    }
    .promo-logo-circle {
        border-radius: 50%;
    }
</style>
