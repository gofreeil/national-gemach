<script lang="ts">
    import { DONATE_KINDS, donateKindDef, type Gemach, type CategoryDef, type DonateOption } from '$lib/gemachData';
    import TagEditor from './TagEditor.svelte';
    import GemachFormQuality from './GemachFormQuality.svelte';
    import OpeningHoursEditor from './OpeningHoursEditor.svelte';
    import { imageDrop } from '$lib/imageDrop';
    import { compressImage, dataUriWeightKb, MAX_GALLERY_IMAGES, MAX_TOTAL_IMAGE_KB } from '$lib/imageCompress';
    import { DEFAULT_FIT, isCustomFit, fitStyle, fitObjectClass, type ImageFit } from '$lib/imageFit';
    import { cleanLink, STRING_MAX } from '$lib/fieldLimits';

    let {
        gemach = null,
        categories,
        cities = [],
        admin = true
    }: {
        // בשמירה שנכשלה הטופס נזרע מחדש מ-CreateGemachInput, ששם הגלריה נקראת `images`
        gemach?: (Partial<Gemach> & { images?: string[] }) | null;
        categories: CategoryDef[];
        cities?: string[];
        // admin=false → טופס בעלים (בלי פקדי אדמין כמו הפעלת לוגו על המפה)
        admin?: boolean;
    } = $props();

    // ערכים התחלתיים של השדות: משתנים שאפשר לכתוב אליהם (bind), לא value={…} ולא defaultValue.
    // value={…} בלי bind נדרס בכל ריצה של אפקט התבנית אחרי הידרציה (מה שהוקלד/סומן נמחק),
    // ו-defaultValue/defaultChecked לא מרונדרים ב-SSR של Svelte 5.55 (השדה מגיע ריק עד ההידרציה).
    // $derived שנכתב: שינוי של המשתמש נשמר, וערך חדש מהשרת מחליף אותו.
    let vName = $derived(gemach?.name ?? '');
    let vIcon = $derived(gemach?.icon ?? '');
    let vCity = $derived(gemach?.city ?? '');
    let vNeighborhood = $derived(gemach?.neighborhood ?? '');
    let vAddress = $derived(gemach?.address ?? '');
    let vFloor = $derived(gemach?.floor ?? '');
    let vApartment = $derived(gemach?.apartment ?? '');
    let vArrival = $derived(gemach?.arrivalNotes ?? '');
    let vPhone = $derived(gemach?.phone ?? '');
    let vContact = $derived(gemach?.contact ?? '');
    let vPhone2 = $derived(gemach?.phone2 ?? '');
    let vContact2 = $derived(gemach?.contact2 ?? '');
    let vNotes = $derived(gemach?.notes ?? '');
    let vMapLogo = $derived(gemach?.mapLogo === 'requested');
    let vNotify = $derived(gemach?.notifyInquiries ?? false);
    let vHide = $derived((gemach?.hideAddress ?? false) ? 'true' : 'false');

    let tags = $state<string[]>(gemach?.tags ? [...gemach.tags] : []);

    // ---- איש קשר וטלפון נוספים ----
    // גמ"ח לא מעט פעמים מתנהל בשתי ידיים (בעל/ת הבית + מתנדב/ת, או קו בית וקו נייד),
    // אבל רוב הגמ"חים עם איש קשר אחד — ולכן הזוג השני מקופל עד שמבקשים אותו,
    // כדי שהטופס לא יתארך לכולם. נפתח מעצמו כשיש כבר ערך שמור.
    let showSecondContact = $state(false);
    const hasSecondContact = $derived(Boolean(gemach?.phone2 || gemach?.contact2));

    // ---- דרכי תרומה ----
    // רוב הגמ"חים לא מגייסים כסף דרך האתר, ולכן הסעיף מקופל כמו איש הקשר הנוסף.
    // גמ"ח יכול להציע כמה דרכים במקביל (ביט + הוראת קבע + העברה) — כל שורה היא
    // סוג + פרטים, ונשלחת כזוג donate_kind/donate_value. מי שממלא לפחות אחת
    // מקבל בכרטיס כפתור "תרום לפעילות זו".
    let donateRows = $state<DonateOption[]>((gemach?.donateOptions ?? []).map((o) => ({ ...o })));
    function addDonateRow() {
        // ברירת המחדל: הסוג הראשון שעוד לא נבחר, כדי שלחיצות חוזרות יציעו דרכים שונות
        const used = new Set(donateRows.map((r) => r.kind));
        const next = DONATE_KINDS.find((k) => !used.has(k.key)) ?? DONATE_KINDS[0];
        donateRows = [...donateRows, { kind: next.key, value: '' }];
    }
    function removeDonateRow(i: number) {
        donateRows = donateRows.filter((_, j) => j !== i);
    }

    // ---- קישורים: לא חוסמים, מנקים ואומרים מה קרה ----
    // קישור לא תקין (הודעה שלמה שהודבקה, כתובת בלי https://) היה עוצר את כל הטופס בבועת
    // דפדפן — שלא מוצגת בדפדפני-פנים של וואטסאפ/טלגרם. עכשיו בעזיבת השדה ממצים את הכתובת
    // מהטקסט ומוסיפים https://; ואם אין שם כתובת בכלל — אומרים שהקישור לא יישמר
    // (השרת משמיט אותו ושומר את שאר הגמ"ח, ראו parseGemachForm).
    // svelte-ignore state_referenced_locally
    let linkValue = $state(gemach?.link ?? '');
    let linkNote = $state('');
    function tidyLink() {
        const typed = linkValue.trim();
        if (!typed) { linkNote = ''; return; }
        const url = cleanLink(typed);
        if (!url) {
            linkNote = 'לא זוהתה כתובת אינטרנט — הקישור לא יישמר. הדביקו כתובת מלאה, למשל https://example.com';
            return;
        }
        linkNote = url !== typed ? 'הוצאנו מהטקסט את הכתובת עצמה — כדאי לוודא שהיא נכונה.' : '';
        linkValue = url;
    }
    function tidyDonateLink(row: DonateOption) {
        if (row.kind !== 'link') return;
        const url = cleanLink(row.value);
        if (url) row.value = url;
    }

    // ---- נושאים ----
    // גמ"ח אחד משרת לא פעם כמה נושאים (ציוד רפואי + ריהוט, ביגוד + תינוקות),
    // ולכן הבחירה מרובה. הסדר הוא סדר הסימון, והראשון הוא הנושא הראשי —
    // הוא שקובע את התווית בכרטיס, את האייקון ואת דף הנושא הראשי בגוגל.
    let selectedCats = $state<string[]>(
        gemach?.categories?.length
            ? [...gemach.categories]
            : (gemach?.category ? [gemach.category] : [])
    );

    function toggleCat(key: string) {
        selectedCats = selectedCats.includes(key)
            ? selectedCats.filter((k) => k !== key)
            : [...selectedCats, key];
    }

    // ---- תמונות ----
    // התמונות נשמרות כ-data URI בתוך הרשומה (ולא ב-Media Library), בדיוק כמו
    // ב"קהילה בשכונה" — כך שתמונה שהועלתה שם נראית כאן ולהפך. ההעלאה מכווצת
    // בצד הלקוח, ולכן מה שנשלח לשרת כבר בגודל סביר.

    let image = $state(gemach?.image ?? '');
    let imageBroken = $state(false);
    const imagePreview = $derived(/^(https?:\/\/|data:image\/|\/)/i.test(image.trim()) ? image.trim() : '');
    $effect(() => { if (imagePreview) imageBroken = false; });   // כתובת חדשה → ניסיון טעינה מחדש

    let images = $state<string[]>([...(gemach?.gallery ?? gemach?.images ?? [])]);

    let busy = $state(false);
    let uploadError = $state('');

    const totalKb = $derived(
        [image, ...images].reduce((sum, src) => sum + dataUriWeightKb(src), 0)
    );

    const OVER_BUDGET = `התמונות חורגות מ-${MAX_TOTAL_IMAGE_KB}KB — הסר תמונה או השתמש בכתובת URL במקום העלאה`;

    async function pickLogo(files: File[]) {
        const file = files.find(f => f.type.startsWith('image/'));
        if (!file) return;
        busy = true;
        uploadError = '';
        try {
            const next = await compressImage(file);
            const rest = images.reduce((s, src) => s + dataUriWeightKb(src), 0);
            if (rest + dataUriWeightKb(next) > MAX_TOTAL_IMAGE_KB) {
                uploadError = OVER_BUDGET;
                return;
            }
            image = next;
            // תמונה חדשה — קומפוזיציה חדשה; המיקוד של הקודמת לא רלוונטי
            dropFit('logo');
        } catch {
            uploadError = 'קובץ התמונה לא נתמך';
        } finally {
            busy = false;
        }
    }

    async function addToGallery(files: File[]) {
        busy = true;
        uploadError = '';
        try {
            const next = [...images];
            let kb = totalKb;
            for (const f of files) {
                if (next.length >= MAX_GALLERY_IMAGES) {
                    uploadError = `אפשר עד ${MAX_GALLERY_IMAGES} תמונות בגלריה`;
                    break;
                }
                if (!f.type.startsWith('image/')) continue;
                try {
                    const src = await compressImage(f);
                    if (kb + dataUriWeightKb(src) > MAX_TOTAL_IMAGE_KB) {
                        uploadError = OVER_BUDGET;
                        break;
                    }
                    kb += dataUriWeightKb(src);
                    next.push(src);
                } catch {
                    uploadError = 'אחד הקבצים אינו תמונה תקינה';
                }
            }
            images = next;
        } finally {
            busy = false;
        }
    }

    /** קבצים שנבחרו ב-<input type="file">; מאפסים כדי שאפשר יהיה לבחור שוב אותו קובץ */
    function onFilePicked(e: Event, handler: (files: File[]) => void) {
        const input = e.currentTarget as HTMLInputElement;
        handler(Array.from(input.files ?? []));
        input.value = '';
    }

    // ---- מיקום-ותקריב (image_fit) ----
    // המעלה בוחר איזה חלק מהתמונה ימלא את משבצות התצוגה (כרטיס, דף הגמ"ח):
    // גרירה בתצוגה המקדימה + מחוון תקריב. נשמר לפי מפתח — 'logo' או אינדקס
    // גלריה — ולכן מחיקה/סידור של הגלריה חייבים להזיז את המפתחות יחד עם התמונות.

    let fit = $state<Record<string, ImageFit>>({ ...(gemach?.imageFit ?? {}) });
    /** המפתח שנערך כרגע בעורך המיקוד (null = סגור) */
    let fitEditing = $state<string | null>(null);

    const fitJson = $derived(JSON.stringify(
        Object.fromEntries(Object.entries(fit).filter(([, f]) => isCustomFit(f)))
    ));

    const editedFit = $derived(fitEditing !== null ? (fit[fitEditing] ?? DEFAULT_FIT) : DEFAULT_FIT);
    const editedSrc = $derived(
        fitEditing === null ? '' : fitEditing === 'logo' ? imagePreview : (images[Number(fitEditing)] ?? '')
    );

    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

    /** מסיר את המיקום של מפתח (חזרה לברירת המחדל — מרכז בלי תקריב) */
    function dropFit(key: string) {
        const next = { ...fit };
        delete next[key];
        fit = next;
    }

    function setEditedFit(patch: Partial<ImageFit>) {
        if (fitEditing === null) return;
        fit = { ...fit, [fitEditing]: { ...editedFit, ...patch } };
    }

    /** מעבר בין "מילוי המשבצת" (חיתוך + תקריב) ל"תמונה שלמה" (בלי חיתוך).
     *  ב"תמונה שלמה" אין תקריב, ולכן z חוזר ל-1. "מילוי" נשמר כ-contain:false
     *  מפורש — מחיקת המפתח הייתה משאירה fit ברירת-מחדל שנשמט בשמירה, ואז
     *  נפילת ה-contain האוטומטית לתמונה רחבה הציגה "תמונה שלמה" בכרטיס בכל זאת. */
    function setContain(on: boolean) {
        if (fitEditing === null) return;
        const { contain: _was, ...rest } = editedFit;
        fit = { ...fit, [fitEditing]: on ? { ...rest, z: 1, contain: true } : { ...rest, contain: false } };
    }

    /** כותב מחדש את מפתחות הגלריה אחרי שינוי סדר/מחיקה (הלוגו נשאר במקומו) */
    function setGalleryFits(arr: (ImageFit | undefined)[]) {
        const next: Record<string, ImageFit> = {};
        if (fit['logo']) next['logo'] = fit['logo'];
        arr.forEach((f, i) => { if (f) next[String(i)] = f; });
        fit = next;
    }

    function moveImage(from: number, to: number) {
        if (to < 0 || to >= images.length) return;
        const fits = images.map((_, j) => fit[String(j)]);
        const next = [...images];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        const [movedFit] = fits.splice(from, 1);
        fits.splice(to, 0, movedFit);
        images = next;
        setGalleryFits(fits);
        if (fitEditing !== null && fitEditing !== 'logo') fitEditing = null;
    }

    function removeGalleryImage(i: number) {
        const fits = images.map((_, j) => fit[String(j)]);
        fits.splice(i, 1);
        images = images.filter((_, j) => j !== i);
        setGalleryFits(fits);
        if (fitEditing !== null && fitEditing !== 'logo') fitEditing = null;
    }

    // ---- גרירת התמונה בעורך המיקוד ----
    let fitImgEl = $state<HTMLImageElement | null>(null);
    let fitDragging = $state(false);
    let dragLast = { x: 0, y: 0 };

    function onFitPointerDown(e: PointerEvent) {
        fitDragging = true;
        dragLast = { x: e.clientX, y: e.clientY };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }

    function onFitPointerMove(e: PointerEvent) {
        if (!fitDragging || fitEditing === null || !fitImgEl?.naturalWidth) return;
        const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const rw = box.width / fitImgEl.naturalWidth;
        const rh = box.height / fitImgEl.naturalHeight;
        // במילוי התמונה גולשת מחוץ למשבצת, ובתמונה שלמה היא קטנה ממנה ונשארת
        // רצועה ריקה. object-position באחוזים מחלק בדיוק את הגלישה/הרצועה, ולכן
        // ‎Δ%‎ = Δpx/טווח — עם היפוך סימן: בגלישה גוררים את חלון-החיתוך, וברצועה
        // גוררים את התמונה עצמה.
        const scale = editedFit.contain ? Math.min(rw, rh) : Math.max(rw, rh) * editedFit.z;
        const overW = fitImgEl.naturalWidth * scale - box.width;
        const overH = fitImgEl.naturalHeight * scale - box.height;
        const dx = e.clientX - dragLast.x;
        const dy = e.clientY - dragLast.y;
        dragLast = { x: e.clientX, y: e.clientY };
        const pan = (v: number, d: number, over: number) =>
            Math.abs(over) < 1 ? undefined : clamp(v - (d / over) * 100, 0, 100);
        const nx = pan(editedFit.x, dx, overW);
        const ny = pan(editedFit.y, dy, overH);
        setEditedFit({
            ...(nx !== undefined ? { x: nx } : {}),
            ...(ny !== undefined ? { y: ny } : {}),
        });
    }

    function onFitPointerUp() {
        fitDragging = false;
    }
</script>

<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
    <!-- שם -->
    <div class="md:col-span-2">
        <label for="f-name" class="block text-sm font-bold text-gray-300 mb-1">שם הגמ"ח <span class="text-red-400">*</span></label>
        <input id="f-name" name="name" required bind:value={vName}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            placeholder='לדוגמה: גמ"ח ציוד רפואי ירושלים' />
    </div>

    <!-- נושאים (בחירה מרובה) -->
    <fieldset class="md:col-span-2">
        <legend class="block text-sm font-bold text-gray-300 mb-1">נושאים <span class="text-red-400">*</span></legend>
        <!-- כל נושא מסומן נשלח כערך נפרד, בסדר הסימון — השרת לוקח את הראשון
             כנושא הראשי. בלי סימון אין ברירת מחדל: גמ"ח לא יפורסם בנושא שלא נבחר. -->
        {#each selectedCats as key (key)}
            <input type="hidden" name="categories" value={key} />
        {/each}
        <!-- בדיקת חובה משלנו (novalidate): בלי שדה אמיתי בקבוצה הזו, "בלי נושא" לא היה
             נתפס ב-input:invalid ונרשם ברשימת "חסר למלא" רק אחרי סבב שרת. לא נשלח (אין name). -->
        <input class="sr-only" tabindex="-1" required data-label="נושא (לפחות אחד)"
            value={selectedCats.length ? 'ok' : ''} />
        <div class="flex flex-wrap gap-2">
            {#each categories as cat (cat.key)}
                {@const idx = selectedCats.indexOf(cat.key)}
                <button type="button" onclick={() => toggleCat(cat.key)} aria-pressed={idx >= 0}
                    class="flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-bold transition-colors
                        {idx >= 0
                            ? 'border-purple-400 bg-purple-600/30 text-white'
                            : 'border-[#3b5794] bg-[#1e293b] text-gray-300 hover:bg-[#243a6e]'}">
                    <span aria-hidden="true">{cat.icon}</span>
                    <span>{cat.label}</span>
                    {#if idx === 0}
                        <span class="rounded-full bg-purple-500 px-1.5 py-0.5 text-[10px] font-black text-white">ראשי</span>
                    {/if}
                </button>
            {/each}
        </div>
        <p class="mt-1.5 text-xs {selectedCats.length === 0 ? 'text-red-300' : 'text-gray-500'}">
            {#if selectedCats.length === 0}
                יש לבחור לפחות נושא אחד
            {:else}
                אפשר לסמן כמה נושאים — הגמ"ח יופיע בסינון של כל אחד מהם. הראשון שסומן הוא הנושא הראשי (הוא שמוצג בכרטיס).
            {/if}
        </p>
    </fieldset>

    <!-- לוגו -->
    <div class="md:col-span-2">
        <span class="block text-sm font-bold text-gray-300 mb-1">לוגו / תמונה ראשית</span>
        <input type="hidden" name="image" value={image} />
        <!-- מיקומי-התמונות של כל הטופס (לוגו + גלריה) — ראו $lib/imageFit -->
        <input type="hidden" name="image_fit" value={fitJson} />
        <div class="flex items-start gap-3">
            <div class="flex h-20 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#3b5794] bg-[#1e293b]">
                {#if imagePreview && !imageBroken}
                    <img src={imagePreview} alt="" class="h-full w-full object-cover" onerror={() => (imageBroken = true)} />
                {:else}
                    <span class="text-2xl" aria-hidden="true">{imageBroken ? '⚠️' : (gemach?.icon || '🖼️')}</span>
                {/if}
            </div>
            <div class="flex-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                    <label use:imageDrop={pickLogo}
                        class="cursor-pointer rounded-xl border border-dashed border-[#4c6cb0] bg-[#1e293b] px-4 py-2.5 text-sm font-bold text-blue-300 transition-colors hover:bg-[#243a6e]">
                        {busy ? '⏳ מעבד...' : '📤 העלה תמונה'}
                        <input type="file" accept="image/*" class="hidden" disabled={busy}
                            onchange={(e) => onFilePicked(e, pickLogo)} />
                    </label>
                    {#if image}
                        <button type="button" onclick={() => { image = ''; imageBroken = false; dropFit('logo'); if (fitEditing === 'logo') fitEditing = null; }}
                            class="rounded-xl bg-[#1c2f5a] px-3 py-2.5 text-sm font-bold text-gray-300 transition-colors hover:bg-red-900/50 hover:text-red-200">
                            הסר
                        </button>
                    {/if}
                    {#if imagePreview && !imageBroken}
                        <button type="button" onclick={() => (fitEditing = fitEditing === 'logo' ? null : 'logo')}
                            aria-pressed={fitEditing === 'logo'}
                            class="rounded-xl px-3 py-2.5 text-sm font-bold transition-colors {fit['logo'] || fitEditing === 'logo'
                                ? 'bg-purple-600/40 text-purple-100 border border-purple-400'
                                : 'bg-[#1c2f5a] text-gray-300 hover:bg-[#243a6e]'}">
                            🎯 חיתוך ומיקום
                        </button>
                    {/if}
                </div>
                {#if image.startsWith('data:')}
                    <p class="mt-2 text-sm text-gray-400">קובץ שהועלה · {dataUriWeightKb(image)}KB</p>
                {:else}
                    <!-- ללא name — הערך נשלח דרך ה-hidden שלמעלה -->
                    <input aria-label="כתובת תמונה" bind:value={image} dir="ltr"
                        class="mt-2 w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none text-right"
                        placeholder="או הדבק כתובת: https://example.com/logo.png" />
                {/if}
                <p class="mt-1 text-xs {imageBroken ? 'text-red-300' : 'text-gray-500'}">
                    {#if imageBroken}
                        התמונה לא נטענה — בדוק את הכתובת. בכרטיס יוצג האימוג'י במקומה.
                    {:else}
                        אפשר לגרור קובץ לכאן. ריק = יוצג האימוג'י של הקטגוריה.
                    {/if}
                </p>
            </div>
        </div>
    </div>

    <!-- אייקון + לוגו על המפה — שורה אחת קומפקטית, אחרי התמונה -->
    <div class="md:col-span-2 flex flex-wrap items-stretch gap-3">
        <div class="flex items-center gap-2">
            <label for="f-icon" class="text-sm font-bold text-gray-300 whitespace-nowrap">אייקון</label>
            <input id="f-icon" name="icon" bind:value={vIcon} maxlength="4"
                class="w-16 rounded-xl border border-[#3b5794] bg-[#1e293b] px-2 py-2 text-center text-lg text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
                placeholder="🤝" />
        </div>

        <!-- שדרוג בתשלום: הלוגו מחליף את הפין במפה של "קהילה בשכונה".
             הבעלים רק מבקש; "שולם" מסמן אדמין (ראו parseGemachForm). -->
        {#if admin}
            <label class="flex flex-1 min-w-[220px] items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-950/30 px-3 py-2 text-sm">
                <span class="font-bold text-amber-200 whitespace-nowrap">🗺️ לוגו על המפה</span>
                <select name="map_logo" value={gemach?.mapLogo ?? ''}
                    class="rounded-lg border border-[#3b5794] bg-[#1e293b] px-2 py-1 text-white focus:outline-none">
                    <option value="">לא</option>
                    <option value="requested">ביקש — ממתין לתשלום</option>
                    <option value="active">פעיל (שולם)</option>
                </select>
            </label>
        {:else if gemach?.mapLogo === 'active'}
            <input type="hidden" name="map_logo" value="active" />
            <div class="flex flex-1 min-w-[220px] items-center rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-3 py-2 text-sm font-bold text-emerald-200">
                🗺️ הלוגו שלך מוצג על המפה ב"קהילה בשכונה"
            </div>
        {:else}
            <label class="flex flex-1 min-w-[220px] cursor-pointer items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-950/30 px-3 py-2 select-none">
                <input type="checkbox" name="map_logo" value="requested" bind:checked={vMapLogo}
                    class="h-4 w-4 accent-amber-500" />
                <span class="text-sm leading-snug">
                    <span class="font-bold text-amber-200">🗺️ שדרוג: הלוגו שלך על המפה — 50 ₪ לחודש</span>
                    <span class="block text-xs text-amber-100/80">לתצוגה במפה של אתר "קהילה בשכונה" במקום הפין הרגיל. נחזור אליך לתשלום לפני ההפעלה.</span>
                </span>
            </label>
        {/if}
    </div>

    <!-- גלריית תמונות -->
    <div class="md:col-span-2">
        <span class="block text-sm font-bold text-gray-300 mb-1">
            גלריית תמונות <span class="font-normal text-gray-500">— עד {MAX_GALLERY_IMAGES}, מוצגות בדף הגמ"ח</span>
        </span>
        {#each images as src, i (i)}
            <input type="hidden" name="images" value={src} />
        {/each}

        <div class="flex flex-wrap gap-2">
            {#each images as src, i (i)}
                <div class="group relative h-24 w-24 overflow-hidden rounded-xl border {fitEditing === String(i) ? 'border-purple-400' : 'border-[#3b5794]'} bg-[#1e293b]">
                    <img {src} alt="תמונת גלריה {i + 1} של הגמ&quot;ח" loading="lazy" decoding="async" class="h-full w-full object-cover"
                        onerror={(e) => (e.currentTarget as HTMLImageElement).classList.add('opacity-30', 'grayscale')} />
                    <!-- עורך המיקוד: איזה חלק מהתמונה ימלא את משבצות התצוגה -->
                    <button type="button" onclick={() => (fitEditing = fitEditing === String(i) ? null : String(i))}
                        aria-pressed={fitEditing === String(i)} aria-label="מיקום תמונה {i + 1} בתצוגה" title="מיקום בתצוגה"
                        class="absolute top-0.5 left-0.5 rounded-full px-1 py-0.5 text-[11px] leading-none transition-colors
                            {fit[String(i)] || fitEditing === String(i) ? 'bg-purple-600/80' : 'bg-black/60 opacity-0 group-hover:opacity-100 focus:opacity-100'}">🎯</button>
                    <div class="absolute inset-x-0 bottom-0 flex justify-between bg-black/70 px-1 py-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button type="button" onclick={() => moveImage(i, i - 1)} disabled={i === 0}
                            class="px-1 text-xs text-white disabled:opacity-30" aria-label="הזז ימינה">→</button>
                        <button type="button" onclick={() => removeGalleryImage(i)}
                            class="px-1 text-xs text-red-300 hover:text-red-200" aria-label="מחק תמונה">✕</button>
                        <button type="button" onclick={() => moveImage(i, i + 1)} disabled={i === images.length - 1}
                            class="px-1 text-xs text-white disabled:opacity-30" aria-label="הזז שמאלה">←</button>
                    </div>
                </div>
            {/each}

            {#if images.length < MAX_GALLERY_IMAGES}
                <label use:imageDrop={addToGallery}
                    class="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#4c6cb0] bg-[#1e293b] text-blue-300 transition-colors hover:bg-[#243a6e]">
                    <span class="text-xl" aria-hidden="true">{busy ? '⏳' : '＋'}</span>
                    <span class="text-xs font-bold">{busy ? 'מעבד' : 'הוסף'}</span>
                    <input type="file" accept="image/*" multiple class="hidden" disabled={busy}
                        onchange={(e) => onFilePicked(e, addToGallery)} />
                </label>
            {/if}
        </div>

        <p class="mt-1.5 text-xs {uploadError ? 'text-red-300' : 'text-gray-500'}">
            {#if uploadError}
                {uploadError}
            {:else}
                {images.length}/{MAX_GALLERY_IMAGES} · אפשר לגרור קבצים · התמונות מכווצות אוטומטית
                {#if totalKb > 0} · סה"כ {totalKb}KB מתוך {MAX_TOTAL_IMAGE_KB}KB{/if}
            {/if}
        </p>

        <!-- עורך המיקוד: המשבצת מדמה את חלון-החיתוך של הכרטיס/דף הגמ"ח —
             גוררים את התמונה כדי לבחור מה ייכנס אליו, והמחוון מקרב פנימה -->
        {#if fitEditing !== null && editedSrc}
            <div class="mt-3 rounded-2xl border border-purple-500/40 bg-[#101d3f] p-3">
                <p class="text-sm font-bold text-purple-200">
                    🎯 חיתוך ומיקום {fitEditing === 'logo' ? 'הלוגו / התמונה הראשית' : `תמונה ${Number(fitEditing) + 1}`}
                </p>
                <p class="mt-0.5 text-xs text-gray-400">
                    גררו את התמונה כדי לבחור איזה חלק ממנה יוצג בכרטיס ובדף הגמ"ח, וקרבו או הרחיקו עם המחוון.
                </p>

                <div class="mt-2 flex flex-wrap items-start gap-4">
                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <div
                        class="relative aspect-[4/3] w-full max-w-[260px] touch-none select-none overflow-hidden rounded-xl border-2 {fitDragging ? 'cursor-grabbing border-purple-300' : 'cursor-grab border-purple-500/60'} bg-[#0f1c3d]"
                        onpointerdown={onFitPointerDown}
                        onpointermove={onFitPointerMove}
                        onpointerup={onFitPointerUp}
                        onpointercancel={onFitPointerUp}
                    >
                        <img bind:this={fitImgEl} src={editedSrc} alt="" draggable="false"
                            class="pointer-events-none h-full w-full {fitObjectClass(editedFit)}"
                            style={fitStyle(editedFit)} />
                    </div>

                    <div class="min-w-[180px] flex-1">
                        <!-- שני קצות הזום-אאוט: "מילוי" חותך את מה שלא נכנס,
                             "תמונה שלמה" מקטין עד שהכול נכנס (בלי חיתוך) -->
                        <div class="inline-flex rounded-xl border border-purple-500/40 bg-[#0f1c3d] p-0.5 text-xs font-bold">
                            <button type="button" onclick={() => setContain(false)} aria-pressed={!editedFit.contain}
                                class="rounded-lg px-2.5 py-1.5 transition-colors {editedFit.contain ? 'text-gray-400 hover:text-gray-200' : 'bg-purple-600 text-white'}">
                                מילוי המשבצת
                            </button>
                            <button type="button" onclick={() => setContain(true)} aria-pressed={!!editedFit.contain}
                                class="rounded-lg px-2.5 py-1.5 transition-colors {editedFit.contain ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-gray-200'}">
                                תמונה שלמה
                            </button>
                        </div>

                        <label class="mt-3 block text-xs font-bold {editedFit.contain ? 'text-gray-500' : 'text-gray-300'}">
                            תקריב · ‏{editedFit.contain ? 'התמונה כולה' : `${Math.round(editedFit.z * 100)}%`}
                            <input type="range" min="1" max="3" step="0.05" value={editedFit.z}
                                disabled={editedFit.contain}
                                oninput={(e) => setEditedFit({ z: Number((e.currentTarget as HTMLInputElement).value) })}
                                class="mt-1 w-full accent-purple-500 disabled:opacity-40" />
                        </label>
                        <div class="mt-3 flex flex-wrap gap-2">
                            <button type="button" onclick={() => { if (fitEditing !== null) dropFit(fitEditing); }}
                                class="rounded-xl bg-[#1c2f5a] px-3 py-1.5 text-xs font-bold text-gray-300 transition-colors hover:bg-[#243a6e]">
                                איפוס למרכז
                            </button>
                            <button type="button" onclick={() => (fitEditing = null)}
                                class="rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-purple-500">
                                סיימתי
                            </button>
                        </div>
                        <p class="mt-2 text-[11px] leading-snug text-gray-500">
                            המיקום נשמר יחד עם הטופס. משבצות התצוגה משתנות מעט בין מסכים — המיקום כאן הוא קירוב טוב לכולן.
                        </p>
                    </div>
                </div>
            </div>
        {/if}
    </div>

    <!-- עיר -->
    <div>
        <label for="f-city" class="block text-sm font-bold text-gray-300 mb-1">עיר <span class="text-red-400">*</span></label>
        <input id="f-city" name="city" required list="cities-list" maxlength={STRING_MAX} bind:value={vCity}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            placeholder="לדוגמה: ירושלים" />
        <datalist id="cities-list">
            <!-- גמ"ח שפועל בכל הארץ (משלוחים/טלפוני) — ראשון, לפני רשימת היישובים -->
            <option value="ארצית"></option>
            {#each cities as c (c)}<option value={c}></option>{/each}
        </datalist>
    </div>

    <!-- שכונה -->
    <div>
        <label for="f-neighborhood" class="block text-sm font-bold text-gray-300 mb-1">שכונה</label>
        <input id="f-neighborhood" name="neighborhood" maxlength={STRING_MAX} bind:value={vNeighborhood}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            placeholder="לדוגמה: קרית משה" />
    </div>

    <!-- כתובת -->
    <div>
        <label for="f-address" class="block text-sm font-bold text-gray-300 mb-1">כתובת</label>
        <input id="f-address" name="address" maxlength={STRING_MAX} bind:value={vAddress}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            placeholder="רחוב ומספר" />
        <!-- רוב הגמ"חים פועלים מדירה פרטית — יש בעלים שלא רוצים את הכתובת באינטרנט.
             הכתובת נשמרת (לעריכה ולניווט בטלפון) אבל לא מתפרסמת; ראו hideAddress. -->
        <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-300">
            <label class="flex items-center gap-2 cursor-pointer select-none">
                <input name="hide_address" type="radio" value="false" bind:group={vHide}
                    class="h-4 w-4 accent-purple-500" />
                <span>חשוף לעיני כל</span>
            </label>
            <label class="flex items-center gap-2 cursor-pointer select-none">
                <input name="hide_address" type="radio" value="true" bind:group={vHide}
                    class="h-4 w-4 accent-purple-500" />
                <span>שמור במערכת בלבד (לצורך סינון עיר ושכונה)</span>
            </label>
        </div>
    </div>

    <!-- קומה ודירה — רוב הגמ"חים פועלים מדירה פרטית, ובלי זה המבקר עומד בלובי -->
    <div class="grid grid-cols-2 gap-3">
        <div>
            <label for="f-floor" class="block text-sm font-bold text-gray-300 mb-1">קומה</label>
            <input id="f-floor" name="floor" bind:value={vFloor}
                class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
                placeholder="לדוגמה: 3" />
        </div>
        <div>
            <label for="f-apartment" class="block text-sm font-bold text-gray-300 mb-1">מספר דירה</label>
            <input id="f-apartment" name="apartment" bind:value={vApartment}
                class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
                placeholder="לדוגמה: 5" />
        </div>
    </div>

    <!-- הוראות הגעה -->
    <div class="md:col-span-2">
        <label for="f-arrival" class="block text-sm font-bold text-gray-300 mb-1">הוראות הגעה</label>
        <input id="f-arrival" name="arrival_notes" bind:value={vArrival}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            placeholder="כניסה מהחצר האחורית, קוד בשער, חניה ברחוב הסמוך..." />
    </div>

    <!-- טלפון -->
    <div>
        <label for="f-phone" class="block text-sm font-bold text-gray-300 mb-1">טלפון</label>
        <input id="f-phone" name="phone" maxlength={STRING_MAX} bind:value={vPhone} inputmode="tel" dir="ltr"
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none text-right"
            placeholder="לדוגמה: 02-5001234" />
        <!-- פניות מהאתר ב-SMS — רק למי שבחר; נשלחות לנייד שבכרטיס (ראו inquiry.ts) -->
        <label class="mt-2 flex items-start gap-2 cursor-pointer select-none text-sm text-gray-300">
            <input name="notify_inquiries" type="checkbox" value="true" bind:checked={vNotify}
                class="mt-0.5 h-4 w-4 accent-purple-500" />
            <span>לקבל התראות ב-SMS כשמישהו שולח הודעה לגמ"ח מהאתר <span class="text-gray-400">(לנייד שבכרטיס)</span></span>
        </label>
    </div>

    <!-- איש קשר -->
    <div>
        <label for="f-contact" class="block text-sm font-bold text-gray-300 mb-1">איש קשר</label>
        <input id="f-contact" name="contact" maxlength={STRING_MAX} bind:value={vContact}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            placeholder="שם האחראי/ת על הגמ&quot;ח" />
    </div>

    <!-- טלפון ואיש קשר נוספים -->
    {#if showSecondContact || hasSecondContact}
        <div>
            <label for="f-phone2" class="block text-sm font-bold text-gray-300 mb-1">טלפון נוסף</label>
            <input id="f-phone2" name="phone2" bind:value={vPhone2} inputmode="tel" dir="ltr"
                class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none text-right"
                placeholder="לדוגמה: 050-1234567" />
        </div>
        <div>
            <label for="f-contact2" class="block text-sm font-bold text-gray-300 mb-1">איש קשר נוסף</label>
            <input id="f-contact2" name="contact2" bind:value={vContact2}
                class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
                placeholder="שם נוסף לפנייה" />
        </div>
    {:else}
        <div class="md:col-span-2 -mt-1">
            <button type="button" onclick={() => (showSecondContact = true)}
                class="text-sm font-bold text-purple-300 hover:text-purple-200 transition-colors">
                ＋ הוסף איש קשר וטלפון נוסף
            </button>
        </div>
    {/if}

    <!-- שעות פעילות — לוח ימים/שעות מובנה, בפורמט המשותף עם "קהילה בשכונה" -->
    <div class="md:col-span-2">
        <span class="block text-sm font-bold text-gray-300 mb-1">שעות פעילות</span>
        <OpeningHoursEditor value={gemach?.hours ?? ''} name="hours" />
    </div>

    <!-- קישור -->
    <div class="md:col-span-2">
        <label for="f-link" class="block text-sm font-bold text-gray-300 mb-1">קישור (אתר / טופס)</label>
        <!-- type=text ולא url: type=url עוצר את כל הטופס בבועת דפדפן על כל מה שאינו כתובת מושלמת.
             בלי maxlength בכוונה — הדבקת הודעה ארוכה לא תיחתך לפני שהכתובת שבתוכה מחולצת. -->
        <input id="f-link" name="link" type="text" inputmode="url" bind:value={linkValue} dir="ltr"
            onblur={tidyLink} oninput={() => (linkNote = '')}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none text-right"
            placeholder="https://..." />
        {#if linkNote}
            <p class="mt-1.5 inline-block rounded-lg border border-amber-400/50 bg-amber-950/80 px-3 py-1.5 text-xs font-semibold text-amber-100">{linkNote}</p>
        {/if}
    </div>

    <!-- דרכי תרומה — אופציונלי, מקופל עד שמבקשים; כמה שורות במקביל -->
    {#if donateRows.length > 0}
        <div class="md:col-span-2 rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-4 space-y-3">
            <div>
                <span class="block text-sm font-black text-emerald-200">💝 דרכי תרומה לפעילות הגמ"ח (אופציונלי)</span>
                <span class="block text-xs text-emerald-100/80 mt-0.5">אפשר כמה דרכים במקביל — ביט, הוראת קבע, העברה בנקאית... בכרטיס הגמ"ח יופיע כפתור "תרום לפעילות זו" עם כולן.</span>
            </div>
            {#each donateRows as row, i (i)}
                {@const def = donateKindDef(row.kind)}
                <div class="grid grid-cols-1 sm:grid-cols-[10rem_1fr_auto] gap-2 items-start">
                    <select name="donate_kind" bind:value={row.kind} aria-label="סוג דרך התרומה"
                        class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-3 py-3 text-white focus:border-purple-500 focus:outline-none">
                        {#each DONATE_KINDS as k (k.key)}
                            <option value={k.key}>{k.icon} {k.label}</option>
                        {/each}
                    </select>
                    {#if def.multiline}
                        <textarea name="donate_value" bind:value={row.value} rows="2" aria-label="פרטי {def.label}"
                            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none resize-y"
                            placeholder={def.placeholder}></textarea>
                    {:else}
                        <!-- type=text גם לקישור (ראו #f-link): בועת הדפדפן לא חוסמת, והכתובת מנוקה בעזיבת השדה -->
                        <input name="donate_value" bind:value={row.value} aria-label="פרטי {def.label}"
                            type="text" inputmode={row.kind === 'bit' ? 'tel' : row.kind === 'link' ? 'url' : undefined} dir="ltr"
                            onblur={() => tidyDonateLink(row)}
                            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none text-right"
                            placeholder={def.placeholder} />
                    {/if}
                    <button type="button" onclick={() => removeDonateRow(i)} aria-label="הסר דרך תרומה"
                        class="rounded-xl border border-[#3b5794] bg-[#1e293b] px-3 py-3 text-gray-300 hover:text-red-300 hover:border-red-400/50 transition-colors">✕</button>
                    {#if row.kind === 'link' && row.value.trim() && !cleanLink(row.value)}
                        <p class="sm:col-start-2 text-xs font-semibold text-amber-300">לא זוהתה כתובת אינטרנט — השורה הזו לא תישמר. הדביקו כתובת מלאה, למשל https://example.com</p>
                    {/if}
                </div>
            {/each}
            <button type="button" onclick={addDonateRow}
                class="text-sm font-bold text-emerald-300 hover:text-emerald-200 transition-colors">
                ＋ הוסף דרך תרומה נוספת
            </button>
        </div>
    {:else}
        <div class="md:col-span-2 -mt-1">
            <button type="button" onclick={addDonateRow}
                class="text-sm font-bold text-emerald-300 hover:text-emerald-200 transition-colors">
                ＋ הוסף אפשרות לתרום לפעילות הגמ"ח
            </button>
        </div>
    {/if}

    <!-- תיאור -->
    <div class="md:col-span-2">
        <!-- חובה לבעלים: התיאור הוא התקציר בכרטיס הגמ"ח ברשימות. אדמין פטור —
             כדי שיוכל לתקן שדות אחרים ברשומות ישנות שיובאו בלי תיאור. -->
        <label for="f-description" class="block text-sm font-bold text-gray-300 mb-1">
            תיאור {#if !admin}<span class="text-red-400">*</span>{/if}
        </label>
        <textarea id="f-description" name="description" rows="3" required={!admin}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none resize-y"
            placeholder="מה הגמ&quot;ח מציע, תנאי השאלה, וכו'">{gemach?.description ?? ''}</textarea>
    </div>

    <!-- הערות -->
    <div class="md:col-span-2">
        <label for="f-notes" class="block text-sm font-bold text-gray-300 mb-1">הערות (מוצג בקטן)</label>
        <input id="f-notes" name="notes" bind:value={vNotes}
            class="w-full rounded-xl border border-[#3b5794] bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            placeholder="הערה קצרה" />
    </div>

    <!-- משוב חי: מה עוד חסר בכרטיס, ומה זה עושה למי שמחפש. יושב אחרי
         השדות ולפני התגים — כלומר מול העיניים ברגע שמסיימים למלא. -->
    <GemachFormQuality />

    <!-- תגים -->
    <div class="md:col-span-2">
        <span class="block text-sm font-bold text-gray-300 mb-1">תגים</span>
        <TagEditor bind:tags name="tags" />
    </div>
</div>

<style>
    /* רמז אינו ערך: טקסט העזרה בשדה ריק נטוי ועמום, כדי שלא ייקרא כשדה מלא.
       קודם "ירושלים" האפור בשדה העיר נראה כמו בחירה קיימת, והמשתמש גילה
       שהשדה בעצם ריק רק כשהדפדפן עצר אותו ב"זהו שדה חובה". */
    input::placeholder,
    textarea::placeholder {
        font-style: italic;
        opacity: 0.8;
    }
</style>
