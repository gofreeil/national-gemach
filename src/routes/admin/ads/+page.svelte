<script lang="ts">
    import type { PageData, ActionData } from './$types';
    import { enhance } from '$app/forms';
    import { invalidateAll } from '$app/navigation';
    import { onMount, onDestroy } from 'svelte';
    import { heMatches } from '$lib/search';
    import { adImgFit, parseAdImageFit } from '$lib/adImageFit';
    import { AD_SLOT_COUNT } from '$lib/rightAdsData';
    import { planFor } from '$lib/adPlans';
    import AdCardPreview from '$lib/components/AdCardPreview.svelte';
    import AdRemoveDialog from '$lib/components/AdRemoveDialog.svelte';

    let { data, form }: { data: PageData; form: ActionData } = $props();

    type Tab = 'pending' | 'approved' | 'rejected' | 'trash';
    let activeTab = $state<Tab>('pending');
    let searchQuery = $state('');
    // 'display' = הסדר שבו הפרסומות מוצגות באתר (כפי שהשרת מחזיר אותן).
    // רק במיון הזה אפשר להחליף מקום - אחרת החצים היו מזיזים ביחס לתצוגה אחרת.
    let sortOrder = $state<'display' | 'newest' | 'oldest'>('display');
    let canDelete = $derived(data.role === 'super_admin');
    let isSuperAdmin = $derived(data.role === 'super_admin');
    /** מתי הפרסומת פורסמה לאחרונה בכל אתרי הרשת (חותמת שנשמרת על עותק שסונכרן מהרשת) */
    function syndicatedAt(ad: unknown): string {
        const at = (ad as { landing?: { _syndicatedAt?: unknown } } | null)?.landing?._syndicatedAt;
        return typeof at === 'string' ? at : '';
    }
    // תקופות הפרסום שאפשר לקצוב מהטבלה (התקופה נספרת מיום הפרסום)
    const DURATION_OPTIONS = [7, 14, 30, 60, 90, 180, 365];
    // 16 המקומות הממוספרים בטור הפרסומות - בורר המקום בטבלת התזמון
    const SLOT_NUMBERS = Array.from({ length: AD_SLOT_COUNT }, (_, i) => i + 1);
    // רביעייה = המקומות שמתחלפים באותה משבצת בטור: א׳ = 1,5,9,13 (העליונה),
    // ב׳ = 2,6,10,14, ג׳ = 3,7,11,15, ד׳ = 4,8,12,16 (התחתונה). הטור עצמו מציג
    // 1-4 יחד, אחריהם 5-8 וכו׳ (ראו RightAdBanner) - אחד מכל רביעייה בכל רגע.
    // צבע ואות לכל רביעייה (רקע בהיר בלבד - כהה נשבר בהדגשת המערכת)
    const GROUP_LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח'];
    const POS_NAMES = ['עליונה', 'שנייה', 'שלישית', 'תחתונה'];
    function slotGroup(n: number): number { return ((n - 1) % 4) + 1; }
    function slotGroupLetter(n: number): string {
        return GROUP_LETTERS[slotGroup(n) - 1] ?? String(slotGroup(n));
    }
    function slotPosName(n: number): string { return POS_NAMES[(n - 1) % 4]; }
    function slotOptionBg(n: number): string {
        const g = slotGroup(n) % 4;
        if (g === 1) return '#dbeafe';
        if (g === 2) return '#dcfce7';
        if (g === 3) return '#fef9c3';
        return '#f3e8ff';
    }
    /** אפשרויות הבורר מקובצות לרביעיות - כל קבוצה מקבלת כותרת optgroup משלה */
    function groupSlotOptions(options: number[]): { letter: string; nums: number[] }[] {
        const byGroup = new Map<number, number[]>();
        for (const n of options) {
            const g = slotGroup(n);
            byGroup.set(g, [...(byGroup.get(g) ?? []), n]);
        }
        return [...byGroup.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([g, nums]) => ({ letter: GROUP_LETTERS[g - 1] ?? String(g), nums }));
    }

    // טבלת התזמון מסודרת לפי תאריך הפרסום - החדשות בראש
    let schedulesByDate = $derived(
        [...data.schedules].sort(
            (a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0)
        )
    );

    // מי תופסת כל מקום בטור - גם מושהית/פגה שומרת את המקום שלה.
    // extra = שכפל פרסומת: המקום תפוס בעותק נוסף של פרסומת שמקומה הראשי אחר
    let slotOccupants = $derived.by(() => {
        const m = new Map<number, { id: string; title: string; extra?: boolean }>();
        for (const s of data.schedules) {
            if (typeof s.slot === 'number') m.set(s.slot, { id: s.id, title: s.title });
        }
        for (const s of data.schedules) {
            for (const n of s.extraSlots ?? []) {
                if (!m.has(n)) m.set(n, { id: s.id, title: s.title, extra: true });
            }
        }
        return m;
    });
    /** שכפל פרסומת - המקומות הפנויים: קודם אלה שבאותו גובה בטור (שם הפרסומת
     *  נשארת קבועה בסבב), אחריהם כל השאר */
    function dupOptions(s: { slot?: number }): { same: number[]; rest: number[] } {
        const free = SLOT_NUMBERS.filter((n) => !slotOccupants.has(n));
        const pos = typeof s.slot === 'number' ? (s.slot - 1) % 4 : -1;
        const same = free.filter((n) => (n - 1) % 4 === pos);
        return { same, rest: free.filter((n) => !same.includes(n)) };
    }
    function shortTitle(t: string): string {
        return t.length > 22 ? t.slice(0, 21) + '…' : t;
    }
    /** תווית אפשרות בבורר המקום: מספר + מיקום ברביעייה; מקום תפוס מסומן עם שם הפרסומת שיושבת בו */
    function slotOptionLabel(n: number, selfId: string): string {
        const base = `${n} · ${slotPosName(n)}`;
        const occ = slotOccupants.get(n);
        if (!occ) return `${base} — פנוי`;
        if (occ.id === selfId) return occ.extra ? `${base} — שכפול שלה` : `${base} — המקום הנוכחי`;
        return `${base} ⚠ ${occ.extra ? 'שכפול: ' : ''}${shortTitle(occ.title)}`;
    }
    // אזהרה חיה מתחת לבורר ברגע שנבחר מקום תפוס (לפי מזהה השורה)
    let slotWarning = $state<Record<string, string>>({});
    function onSlotPick(e: Event, self: { id: string }) {
        const n = Number((e.currentTarget as HTMLSelectElement).value);
        const occ = slotOccupants.get(n);
        slotWarning = {
            ...slotWarning,
            [self.id]: !occ || occ.id === self.id
                ? ''
                : occ.extra
                    ? `מקום ${n} הוא שכפול של "${shortTitle(occ.title)}" — לחיצה על "העבר" תבטל את השכפול הזה`
                    : `מקום ${n} תפוס ע"י "${shortTitle(occ.title)}" — לחיצה על "העבר" תחליף ביניהן`,
        };
    }
    // תצוגה מקדימה של הכרטיס כפי שהוא באמת מוצג בטור הפרסומות באתר:
    // ריחוף על הכותרת בטבלת התזמון (דסקטופ) או הקשה עליה (נייד/דסקטופ)
    let approvedById = $derived(new Map(data.approved.map((a) => [a.id, a] as const)));
    let hoverPreview = $state<{ id: string; x: number; y: number } | null>(null);
    let modalPreviewId = $state<string | null>(null);
    const PREVIEW_W = 144, PREVIEW_H = 490; // מידות הכרטיס האמיתי בטור (w-36 × h-[490px])
    function openHoverPreview(e: MouseEvent, id: string) {
        if (!approvedById.has(id)) return;
        // מסך מגע - אין ריחוף אמיתי; ההקשה פותחת את המודאל במקום
        if (window.matchMedia('(hover: none)').matches) return;
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        // הכרטיס צף משמאל לתא, מוצמד לגבולות המסך - מחוץ למכל הגלילה של
        // הטבלה (fixed), אחרת ה-overflow היה חותך אותו
        const y = Math.max(8, Math.min(window.innerHeight - PREVIEW_H - 8, r.top + r.height / 2 - PREVIEW_H / 2));
        const x = Math.max(8, r.left - PREVIEW_W - 16);
        hoverPreview = { id, x, y };
    }

    /** אישור אחרון לפני העברה למקום תפוס - אישור = החלפה, ביטול = כלום לא זז */
    function confirmSlotMove(e: MouseEvent, self: { id: string; title: string; slot?: number | null }) {
        const form = (e.currentTarget as HTMLButtonElement).form;
        const sel = form?.elements.namedItem('slot');
        const n = Number((sel as HTMLSelectElement | null)?.value);
        const occ = slotOccupants.get(n);
        if (!occ || occ.id === self.id) return;
        const ok = confirm(
            occ.extra
                ? `⚠ מקום ${n} הוא שכפול של "${occ.title}".\n\n` +
                  `אישור - "${self.title}" תעבור למקום ${n}, והשכפול של "${occ.title}" שם יבוטל (המקום הראשי שלה לא זז).\n` +
                  `ביטול - ההעברה מתבטלת.`
                : `⚠ מקום ${n} כבר תפוס על ידי "${occ.title}".\n\n` +
            `אישור — החלפה: "${self.title}" תעבור למקום ${n}, ו"${occ.title}" תעבור למקום ${self.slot ?? '-'}.\n` +
            `ביטול — ההעברה מתבטלת ושתי הפרסומות נשארות במקומן.`
        );
        if (!ok) e.preventDefault();
    }
    let canReorder = $derived(sortOrder === 'display' && !searchQuery.trim());

    /** מספר המקום של פרסומת מאושרת; לממתינות/נדחות אין מקום */
    function slotOf(ad: unknown, fallback: number): number {
        const s = (ad as { slot?: unknown } | null)?.slot;
        return typeof s === 'number' ? s : fallback;
    }

    // בחירה רב-פריטית
    let selected = $state<Set<string>>(new Set());
    function toggleSelect(id: string) {
        const next = new Set(selected);
        if (next.has(id)) next.delete(id); else next.add(id);
        selected = next;
    }
    function clearSelection() { selected = new Set(); }
    function selectAllVisible(ids: string[]) {
        const next = new Set(selected);
        for (const id of ids) next.add(id);
        selected = next;
    }

    // עריכה בשורה
    let editingId = $state<string | null>(null);
    let editTitle = $state('');
    let editSubtitle = $state('');
    let editCta = $state('');
    let editHover = $state('');
    function startEdit(ad: any) {
        editingId = ad.id;
        editTitle = ad.title ?? '';
        editSubtitle = ad.subtitle ?? '';
        editCta = ad.cta ?? '';
        editHover = ad.hoverText ?? '';
    }
    function cancelEdit() { editingId = null; }

    // רענון אוטומטי כל 30 שניות (כדי לראות פרסומות חדשות שנכנסות).
    //
    // הבדיקה עוברת דרך /admin/ads-review/signal - חתימה של עשרות בייטים -
    // ו-invalidateAll() (שמושך מחדש את כל הפרסומות על התמונות שבהן) רץ רק
    // כשהחתימה השתנתה. קודם הוא רץ בכל פעימה, וטאב אדמין שנשאר פתוח שרף כך
    // מגה-בייטים כל חצי דקה.
    let autoRefresh = $state(true);
    let refreshTimer: ReturnType<typeof setInterval> | null = null;
    let lastRefresh = $state(Date.now());
    let lastSig: string | null = null;
    onMount(() => {
        refreshTimer = setInterval(async () => {
            if (!autoRefresh || document.visibilityState !== 'visible') return;
            try {
                const res = await fetch('/admin/ads/signal');
                if (!res.ok) return;
                const { sig } = (await res.json()) as { sig?: string };
                if (typeof sig !== 'string') return;
                // הפעימה הראשונה רק לומדת את המצב הנוכחי - הדף הרגע נטען
                if (lastSig !== null && sig !== lastSig) {
                    await invalidateAll();
                    lastRefresh = Date.now();
                }
                lastSig = sig;
            } catch { /* תקלת רשת זמנית - ננסה בפעימה הבאה */ }
        }, 30000);
    });
    onDestroy(() => { if (refreshTimer) clearInterval(refreshTimer); });

    // חישוב רשימות מסוננות
    function applyFilter<T extends { title?: string; subtitle?: string; submittedBy?: { email?: string; name?: string }; submittedAt: string }>(list: T[]): T[] {
        const q = searchQuery.trim().toLowerCase();
        const filtered = q
            ? list.filter(a =>
                heMatches(q, a.title, a.subtitle, a.submittedBy?.email, a.submittedBy?.name))
            : list;
        // הסדר מהשרת = סדר התצוגה באתר (מיקום ידני, ואחריו החדשות ביותר)
        if (sortOrder === 'display') return [...filtered];
        return [...filtered].sort((x, y) => {
            const xt = new Date(x.submittedAt).getTime();
            const yt = new Date(y.submittedAt).getTime();
            return sortOrder === 'newest' ? yt - xt : xt - yt;
        });
    }

    let pendingList = $derived(applyFilter(data.pending.filter(p => p.status === 'pending')));
    let rejectedList = $derived(applyFilter(data.pending.filter(p => p.status === 'rejected')));
    let approvedList = $derived(applyFilter(data.approved));

    let visibleList = $derived(
        activeTab === 'pending' ? pendingList :
        activeTab === 'approved' ? approvedList :
        activeTab === 'rejected' ? rejectedList :
        []
    );
    // האשפה: נמחקו (שחזור) ופג תוקפן (חידוש) — מהשרת, החדשות בראש
    let trash = $derived(data.trash ?? []);
    let trashOpen = $state(false);
    // תצוגה מקדימה מהאשפה: הכרטיס המלא (פגות נמצאות ב-data.approved), ולמחוקות — נתוני האשפה
    let trashPreview = $state<any>(null);
    function openTrashPreview(t: any) {
        trashPreview = (data.approved as any[]).find((a) => a.id === t.id) ?? t;
    }

    // "מחק" פותח חלון עם כרטיס הפרסומת שנמחקת - לראות בדיוק מה מוחקים
    let removeAsk = $state<{ form: HTMLFormElement; ad: any } | null>(null);
    function askRemove(e: MouseEvent, ad: any, question = '') {
        const form = (e.currentTarget as HTMLButtonElement).form;
        if (form && ad) { e.preventDefault(); removeAsk = { form, ad }; return; }
        if (question && !confirm(question)) e.preventDefault();
    }
    function finishRemove() {
        const form = removeAsk?.form;
        removeAsk = null;
        form?.requestSubmit();
    }

    let visibleSelectedIds = $derived(
        Array.from(selected).filter(id => visibleList.some(a => a.id === id))
    );

    function fmtDate(s?: string) {
        if (!s) return '';
        return new Date(s).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    }

    // תאריך ושעה בשתי שורות נפרדות בטבלת התזמון - חוסך רוחב כדי שכל
    // הטבלה תיכנס ברוחב המסך בלי גלילה אופקית
    function fmtDay(s?: string) {
        if (!s) return '';
        return new Date(s).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit' });
    }
    function fmtTime(s?: string) {
        if (!s) return '';
        return new Date(s).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    }

    // חלון הקציבה: כל פרטי התקופה והתשלום של הפרסומת + קציבה מהירה
    // במסלולים או תאריך תפוגה שרירותי. נפתח מכפתור "קצוב" בטבלת התזמון.
    let durationModal = $state<(typeof data.schedules)[number] | null>(null);
    /** תאריך ISO → ערך של <input type="date"> */
    const toDateInput = (iso?: string) => (iso ? iso.slice(0, 10) : '');
    /** סגירת החלון עם שליחת טופס מתוכו - הנתונים כבר נתפסו ע"י enhance */
    function closeOnSubmit() {
        durationModal = null;
        return async ({ update }: { update: () => Promise<void> }) => update();
    }
</script>

<svelte:head>
    <title>אישור פרסומות - מנהל ראשי</title>
</svelte:head>

<div class="max-w-6xl mx-auto px-3 md:px-4 py-4 md:py-10" dir="rtl">
    <!-- כותרת + ניווט -->
    <header class="mb-5 md:mb-6 flex flex-wrap items-start gap-3 justify-between">
        <div class="min-w-0">
            <h1 class="text-2xl md:text-3xl font-black text-white mb-1">📢 אישור פרסומות</h1>
            <p class="text-xs md:text-sm text-gray-400">פרסומות שנשלחו על־ידי משתמשים - אשר/דחה לפני פרסום באתר.</p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
            <a href="/admin"
               class="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-gray-300 text-xs font-bold hover:bg-white/10">
                ← לוח ניהול
            </a>
            <a href="/profile"
               class="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-gray-300 text-xs font-bold hover:bg-white/10">
                פרופיל
            </a>
            <button type="button"
                    onclick={() => { invalidateAll(); lastRefresh = Date.now(); }}
                    class="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-bold hover:bg-amber-500/25"
                    title="רענן עכשיו">
                🔄 רענן
            </button>
            <label class="text-xs text-gray-400 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" bind:checked={autoRefresh} class="accent-amber-500" />
                רענון אוטומטי
            </label>
        </div>
    </header>

    {#if data.backendUnavailable}
        <div class="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            ⚠️ הבאקאנד (Strapi) לא זמין כרגע - הרשימות והסטטיסטיקות עשויות להיות חלקיות. נסה לרענן בעוד רגע.
        </div>
    {/if}

    <!-- סטטיסטיקות -->
    <section class="grid grid-cols-2 md:grid-cols-5 gap-2 md:gap-3 mb-5">
        <div class="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-center">
            <div class="text-[10px] md:text-xs text-amber-300 font-bold uppercase tracking-wide">ממתינות</div>
            <div class="text-2xl md:text-3xl font-black text-amber-200">{data.stats.pending}</div>
        </div>
        <div class="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 text-center">
            <div class="text-[10px] md:text-xs text-emerald-300 font-bold uppercase tracking-wide">פורסמו</div>
            <div class="text-2xl md:text-3xl font-black text-emerald-200">{data.stats.approved}</div>
        </div>
        <div class="rounded-xl border border-red-500/30 bg-red-500/5 px-3 py-2.5 text-center">
            <div class="text-[10px] md:text-xs text-red-300 font-bold uppercase tracking-wide">נדחו</div>
            <div class="text-2xl md:text-3xl font-black text-red-200">{data.stats.rejected}</div>
        </div>
        <div class="rounded-xl border border-blue-500/30 bg-blue-500/5 px-3 py-2.5 text-center">
            <div class="text-[10px] md:text-xs text-blue-300 font-bold uppercase tracking-wide">השבוע נשלחו</div>
            <div class="text-2xl md:text-3xl font-black text-blue-200">{data.stats.submittedThisWeek}</div>
        </div>
        <div class="rounded-xl border border-purple-500/30 bg-purple-500/5 px-3 py-2.5 text-center col-span-2 md:col-span-1">
            <div class="text-[10px] md:text-xs text-purple-300 font-bold uppercase tracking-wide">השבוע אושרו</div>
            <div class="text-2xl md:text-3xl font-black text-purple-200">{data.stats.approvedThisWeek}</div>
        </div>
    </section>

    <!-- הודעות -->
    {#if form?.success}
        <div class="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-emerald-200 text-sm font-bold">
            ✅ {form.message}
        </div>
    {/if}
    {#if form && 'error' in form && form.error}
        <div class="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-red-200 text-sm font-bold">
            ❌ {form.error}
        </div>
    {/if}

    <!-- טאבים -->
    <div class="flex gap-1.5 md:gap-2 mb-4 overflow-x-auto pb-1">
        <button type="button" onclick={() => { activeTab = 'pending'; clearSelection(); }}
                class="px-4 py-2 rounded-xl font-black text-sm whitespace-nowrap transition-all
                       {activeTab === 'pending' ? 'bg-amber-500 text-black' : 'bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10'}">
            ⏳ ממתינות ({data.stats.pending})
        </button>
        <button type="button" onclick={() => { activeTab = 'approved'; clearSelection(); }}
                class="px-4 py-2 rounded-xl font-black text-sm whitespace-nowrap transition-all
                       {activeTab === 'approved' ? 'bg-emerald-500 text-black' : 'bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10'}">
            ✅ פורסמו ({data.stats.approved})
        </button>
        <button type="button" onclick={() => { activeTab = 'rejected'; clearSelection(); }}
                class="px-4 py-2 rounded-xl font-black text-sm whitespace-nowrap transition-all
                       {activeTab === 'rejected' ? 'bg-red-500 text-white' : 'bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10'}">
            ❌ נדחו ({data.stats.rejected})
        </button>
        <button type="button" onclick={() => { activeTab = 'trash'; clearSelection(); }}
                title="פרסומות שנמחקו או שפג תוקפן — לשחזור או לחידוש"
                class="px-4 py-2 rounded-xl font-black text-sm whitespace-nowrap transition-all
                       {activeTab === 'trash' ? 'bg-gray-200 text-black' : 'bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10'}">
            🗑 אשפה ({trash.length})
        </button>
    </div>

    <!-- חיפוש + מיון -->
    <div class="flex flex-wrap gap-2 md:gap-3 mb-4">
        <input type="text" bind:value={searchQuery}
               placeholder="🔎 חיפוש לפי כותרת, תיאור או מגיש..."
               class="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm placeholder:text-gray-500 focus:outline-none focus:border-amber-400/50" />
        <select bind:value={sortOrder}
                class="px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/50">
            <option value="display" style="background:#fff;color:#111">סדר התצוגה באתר</option>
            <option value="newest" style="background:#fff;color:#111">חדש לישן</option>
            <option value="oldest" style="background:#fff;color:#111">ישן לחדש</option>
        </select>
    </div>

    <!-- שורת בחירה רב־פריטית (רק ב-pending) -->
    {#if activeTab === 'pending' && visibleList.length > 0}
        <div class="flex flex-wrap items-center gap-2 mb-3 px-3 py-2 rounded-xl bg-white/5 border border-white/10">
            <button type="button"
                    onclick={() => selectAllVisible(visibleList.map(a => a.id))}
                    class="text-xs font-bold text-amber-300 hover:text-amber-200">
                בחר הכל ({visibleList.length})
            </button>
            <span class="text-gray-600 text-xs">·</span>
            <button type="button" onclick={clearSelection}
                    class="text-xs font-bold text-gray-400 hover:text-gray-300">
                נקה
            </button>
            {#if visibleSelectedIds.length > 0}
                <span class="text-xs text-gray-300 mr-2">נבחרו {visibleSelectedIds.length}</span>
                <form method="POST" action="?/bulkApprove" use:enhance={() => async ({ update }) => { clearSelection(); await update(); }}
                      class="inline-flex">
                    <input type="hidden" name="ids" value={visibleSelectedIds.join(',')} />
                    <button type="submit"
                            class="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-xs hover:bg-emerald-400">
                        ✅ אשר את הנבחרים
                    </button>
                </form>
                <form method="POST" action="?/bulkReject" use:enhance={() => async ({ update }) => { clearSelection(); await update(); }}
                      class="inline-flex gap-1">
                    <input type="hidden" name="ids" value={visibleSelectedIds.join(',')} />
                    <input type="text" name="reason" placeholder="סיבת דחייה (אופציונלי)"
                           class="px-2 py-1 rounded-lg bg-black/30 border border-white/10 text-white text-xs w-40" />
                    <button type="submit"
                            class="px-3 py-1.5 rounded-lg bg-red-600 text-white font-black text-xs hover:bg-red-500">
                        ❌ דחה את הנבחרים
                    </button>
                </form>
            {/if}
        </div>
    {/if}

    <!-- רשימה -->
    {#if activeTab === 'trash'}
        <!-- אשפה: נמחקה = שחזור למצב הקודם (המקום והתוקף נשמרו); פגה = חידוש לתקופה חדשה -->
        {#if trash.length === 0}
            <div class="text-center py-12 text-gray-500 text-sm italic border border-dashed border-white/10 rounded-2xl">האשפה ריקה</div>
        {/if}
        {@render trashRows()}
    {:else if visibleList.length === 0}
        <div class="text-center py-12 text-gray-500 text-sm italic border border-dashed border-white/10 rounded-2xl">
            {searchQuery ? 'לא נמצאו תוצאות לחיפוש' :
             activeTab === 'pending' ? 'אין פרסומות שממתינות לאישור' :
             activeTab === 'approved' ? 'עוד לא פורסמו פרסומות' : 'אין פרסומות שנדחו'}
        </div>
    {:else}
        <div class="grid gap-3 md:gap-4">
            {#each visibleList as ad, adIndex (ad.id)}
                <article class="rounded-2xl border border-white/10 bg-white/5 p-3 md:p-5">
                    {#if activeTab === 'approved'}
                        <!-- מיקום הפרסומת בטור הפרסומות באתר + החלפת מקום -->
                        <div class="flex items-center gap-2 mb-3 pb-3 border-b border-white/10 flex-wrap">
                            <span class="inline-flex items-center justify-center min-w-7 h-7 px-1.5 rounded-lg border border-black/20 font-black text-sm whitespace-nowrap"
                                  style="background:{slotOptionBg(slotOf(ad, adIndex + 1))};color:#111"
                                  title="רביעייה {slotGroupLetter(slotOf(ad, adIndex + 1))}׳ · המשבצת ה{slotPosName(slotOf(ad, adIndex + 1))} בטור">
                                {slotOf(ad, adIndex + 1)} · {slotGroupLetter(slotOf(ad, adIndex + 1))}׳
                            </span>
                            <span class="text-[11px] md:text-xs text-gray-400 font-bold">
                                מקום {slotOf(ad, adIndex + 1)} מתוך {AD_SLOT_COUNT} בטור הפרסומות
                            </span>
                            {#if canReorder}
                                <div class="flex items-center gap-1.5 mr-auto">
                                    <form method="POST" action="?/move" use:enhance>
                                        <input type="hidden" name="id" value={ad.id} />
                                        <input type="hidden" name="dir" value="up" />
                                        <button type="submit" disabled={adIndex === 0}
                                                class="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-gray-200 font-black text-xs hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed"
                                                title="העלה מקום אחד למעלה">
                                            ▲ למעלה
                                        </button>
                                    </form>
                                    <form method="POST" action="?/move" use:enhance>
                                        <input type="hidden" name="id" value={ad.id} />
                                        <input type="hidden" name="dir" value="down" />
                                        <button type="submit" disabled={adIndex === visibleList.length - 1}
                                                class="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-gray-200 font-black text-xs hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed"
                                                title="הורד מקום אחד למטה">
                                            ▼ למטה
                                        </button>
                                    </form>
                                </div>
                            {:else}
                                <span class="text-[10px] text-gray-500 mr-auto">
                                    כדי להחליף מקום - בחר מיון "סדר התצוגה באתר" ונקה את החיפוש
                                </span>
                            {/if}
                        </div>
                    {/if}
                    <div class="flex flex-col md:flex-row gap-3 md:gap-4">
                        {#if activeTab === 'pending'}
                            <label class="flex-shrink-0 inline-flex items-start pt-1 cursor-pointer">
                                <input type="checkbox"
                                       checked={selected.has(ad.id)}
                                       onchange={() => toggleSelect(ad.id)}
                                       class="w-5 h-5 accent-amber-500" />
                            </label>
                        {/if}

                        {#if ad.mainImage}
                            <!-- אותו מיקום/זום שהמפרסם קבע בבילדר — המנהל מאשר את מה שבאמת יוצג -->
                            <div class="relative overflow-hidden w-full md:w-40 h-32 md:h-40 rounded-xl border border-white/10 flex-shrink-0">
                                {#if ad.adStyle?.readyMade}
                                    <!-- פרסומת מוכנה: כל התמונה נראית (contain), כמו באתר -->
                                    <img src={ad.mainImage} alt="הפרסומת המוכנה של {ad.title}" loading="lazy" decoding="async"
                                         class="w-full h-full bg-gray-900 object-contain" />
                                    <span class="absolute right-1 bottom-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-300"
                                          title="המפרסם העלה פרסומת גמורה משלו, והיא מוצגת כמו שהיא, בלי כותרת וסלוגן מעליה">פרסומת מוכנה</span>
                                {:else}
                                    <img src={ad.mainImage} alt="התמונה הראשית של {ad.title}" loading="lazy" decoding="async"
                                         class="w-full h-full object-cover"
                                         use:adImgFit={parseAdImageFit(ad.mainImageFit)} />
                                {/if}
                            </div>
                        {/if}

                        <div class="flex-1 min-w-0">
                            {#if editingId === ad.id}
                                <form method="POST" action="?/update" use:enhance={() => async ({ update }) => { editingId = null; await update(); }}
                                      class="space-y-2">
                                    <input type="hidden" name="id" value={ad.id} />
                                    <input type="text" name="title" bind:value={editTitle}
                                           class="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-amber-400/40 text-white font-bold text-base" />
                                    <input type="text" name="subtitle" bind:value={editSubtitle}
                                           class="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-sm" />
                                    <input type="text" name="cta" bind:value={editCta} placeholder="טקסט CTA"
                                           class="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs" />
                                    <!-- textarea ולא input: המפרסם יכול לרדת שורה בטקסט ה-hover,
                                         ו-input היה משטח את ירידות השורה בכל שמירה של האדמין -->
                                    <textarea name="hoverText" bind:value={editHover} placeholder="טקסט hover" rows="2"
                                              class="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs resize-y"></textarea>
                                    <div class="flex gap-2">
                                        <button type="submit"
                                                class="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-black text-xs">
                                            💾 שמור
                                        </button>
                                        <button type="button" onclick={cancelEdit}
                                                class="px-3 py-1.5 rounded-lg bg-white/10 text-gray-300 text-xs">
                                            ביטול
                                        </button>
                                    </div>
                                </form>
                            {:else}
                                <!-- המפרסם הקליד קוד-בעלים בבילדר: בקשה לפרסום חינם -
                                     האדמין מוודא את הזכאות לפני האישור -->
                                {#if ad.codeRequested && ad.status === 'pending'}
                                    <div class="mb-2 rounded-lg border border-amber-400/50 bg-amber-500/10 px-2.5 py-1.5">
                                        <p class="text-[11px] md:text-xs font-black text-amber-200 m-0">
                                            🎟 הוזן קוד בעלים - בקשה לפרסום חינם
                                        </p>
                                        <p class="text-[10px] md:text-[11px] text-amber-100/70 m-0 mt-0.5">
                                            מומלץ לוודא את הזכאות לפני האישור.
                                        </p>
                                    </div>
                                {/if}
                                <!-- מפרסם חוזר ששיפר את הפרסומת שלו: לא בקשה חדשה אלא גרסה
                                     מעודכנת, והאישור מחליף את הישנה במקום להוסיף פרסומת שנייה -->
                                {#if ad.replacesAdId && ad.status === 'pending'}
                                    {@const prevLive = data.approved.some(a => a.id === ad.replacesAdId)}
                                    <div class="mb-2 rounded-lg border border-blue-400/40 bg-blue-500/10 px-2.5 py-1.5">
                                        <p class="text-[11px] md:text-xs font-black text-blue-200 m-0">
                                            🔄 עדכון לפרסומת קיימת{ad.replacesTitle ? ` - גרסה קודמת: "${ad.replacesTitle}"` : ''}
                                        </p>
                                        <p class="text-[10px] md:text-[11px] text-blue-100/70 m-0 mt-0.5">
                                            {prevLive
                                                ? 'עם האישור הגרסה הזו נכנסת במקום הישנה, באותו מקום בטור ועם אותו תאריך סיום - הישנה יורדת מהאתר.'
                                                : 'למפרסם אין כרגע פרסומת פעילה על האתר - האישור פשוט יפרסם את הגרסה הזו.'}
                                        </p>
                                    </div>
                                {:else if ad.supersededBy}
                                    <div class="mb-2 rounded-lg border border-gray-500/40 bg-white/5 px-2.5 py-1.5">
                                        <p class="text-[11px] md:text-xs font-black text-gray-300 m-0">
                                            🔄 גרסה ישנה - הוחלפה בגרסה מעודכנת של המפרסם
                                        </p>
                                    </div>
                                {/if}
                                <h3 class="text-base md:text-lg font-black text-white mb-1">{ad.title}</h3>
                                <p class="text-xs md:text-sm text-gray-300 mb-1">{ad.subtitle}</p>
                                {#if ad.cta}
                                    <p class="text-[10px] md:text-xs text-amber-300 mb-2">CTA: {ad.cta}</p>
                                {/if}
                                {#if ad.hoverText}
                                    <p class="text-[10px] md:text-xs text-gray-500 mb-2">Hover: {ad.hoverText}</p>
                                {/if}
                                <div class="text-[10px] md:text-xs text-gray-400 space-y-0.5">
                                    {#if ad.submittedBy?.email}<div>📧 {ad.submittedBy.email}</div>{/if}
                                    <div>📅 נשלח: {fmtDate(ad.submittedAt)}</div>
                                    {#if ad.decidedAt}<div>🕒 הוחלט: {fmtDate(ad.decidedAt)}</div>{/if}
                                    {#if ad.landing?.phone}<div>☎️ {ad.landing.phone}</div>{/if}
                                    {#if ad.landing?.website}<div>🌐 {ad.landing.website}</div>{/if}
                                    {#if ad.landing?.address}<div>📍 {ad.landing.address}</div>{/if}
                                    {#if ad.rejectionReason}<div class="text-red-300">❌ סיבת דחייה: {ad.rejectionReason}</div>{/if}
                                    {#if syndicatedAt(ad)}<div class="text-sky-300">🌐 פורסמה בכל אתרי הרשת: {fmtDate(syndicatedAt(ad))}</div>{/if}
                                </div>
                            {/if}
                        </div>
                    </div>

                    {#if editingId !== ad.id}
                        <details class="mt-3 text-xs text-gray-300">
                            <summary class="cursor-pointer text-amber-300 font-bold">תצוגה מקדימה של דף הנחיתה</summary>
                            <div class="mt-2 p-3 rounded-lg bg-black/40 border border-white/10 space-y-2">
                                {#if ad.landing?.headline}<p class="font-bold text-white">{ad.landing.headline}</p>{/if}
                                {#if ad.landing?.pitch}<p>{ad.landing.pitch}</p>{/if}
                                {#if ad.landing?.advantages?.some((a: string) => a?.trim())}
                                    <ul class="list-disc pr-5">
                                        {#each ad.landing.advantages as a}
                                            {#if a?.trim()}<li>{a}</li>{/if}
                                        {/each}
                                    </ul>
                                {/if}
                                <!-- preview=1: הכרטיס הזה מוצג גם ב"ממתינות" ו"נדחו",
                                     ושם /ads/<id> חסום לציבור. השרת פותח אותו לסופר-אדמין בלבד. -->
                                <a href={`/ads/${ad.id}?preview=1`} target="_blank" rel="noopener noreferrer"
                                   class="inline-block mt-2 px-3 py-1.5 rounded-lg bg-white/10 text-amber-300 font-bold hover:bg-white/15">
                                    פתח את דף הנחיתה המלא →
                                </a>
                            </div>
                        </details>

                        <!-- פעולות לפי טאב -->
                        <div class="mt-4 flex flex-wrap gap-2">
                            {#if activeTab === 'pending'}
                                {@const replacesLive = !!ad.replacesAdId && data.approved.some(a => a.id === ad.replacesAdId)}
                                <form method="POST" action="?/approve" use:enhance>
                                    <input type="hidden" name="id" value={ad.id} />
                                    <button type="submit"
                                            class="px-4 py-2 rounded-xl bg-emerald-500 text-black font-black text-sm hover:bg-emerald-400"
                                            title={replacesLive ? 'אשר את הגרסה החדשה במקום הישנה' : 'אשר ופרסם בטור הפרסומות'}>
                                        {replacesLive ? '✅ אשר והחלף את הישנה' : '✅ אשר ופרסם'}
                                    </button>
                                </form>
                                {#if replacesLive}
                                    <!-- מפרסם שבאמת רוצה שתי פרסומות במקביל, ולא שדרג את הקיימת -->
                                    <form method="POST" action="?/approve" use:enhance>
                                        <input type="hidden" name="id" value={ad.id} />
                                        <input type="hidden" name="keepPrevious" value="1" />
                                        <button type="submit"
                                                class="px-4 py-2 rounded-xl bg-white/5 border border-white/15 text-gray-300 font-black text-sm hover:bg-white/10"
                                                title="הישנה תישאר על האתר וזו תתווסף לידה">
                                            ➕ אשר כפרסומת נוספת
                                        </button>
                                    </form>
                                {/if}
                                <button type="button" onclick={() => startEdit(ad)}
                                        class="px-4 py-2 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-200 font-black text-sm hover:bg-blue-500/30">
                                    ✏️ ערוך לפני אישור
                                </button>
                                <form method="POST" action="?/reject" use:enhance class="flex gap-2 flex-1 min-w-[220px]">
                                    <input type="hidden" name="id" value={ad.id} />
                                    <input type="text" name="reason" placeholder="סיבת דחייה (אופציונלי)"
                                           class="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" />
                                    <button type="submit"
                                            class="px-4 py-2 rounded-xl bg-red-600 text-white font-black text-sm hover:bg-red-500">
                                        ❌ דחה
                                    </button>
                                </form>
                            {:else if activeTab === 'approved'}
                                <a href={`/ads/${ad.id}`} target="_blank" rel="noopener"
                                   class="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 font-black text-sm hover:bg-amber-500/25">
                                    פתח דף נחיתה
                                </a>
                                <button type="button" onclick={() => startEdit(ad)}
                                        class="px-4 py-2 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-200 font-black text-sm hover:bg-blue-500/30">
                                    ✏️ ערוך
                                </button>
                                {#if isSuperAdmin}
                                    <!-- עריכה מלאה (סופר-אדמין) = אותו מסלול של המפרסם: דשבורד הנכס →
                                         הבונה → שמירה במקום. הבעלות, הסטטוס והתוקף נשארים -->
                                    <a href={`/advertise/manage/${ad.id}`}
                                       class="px-4 py-2 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-200 font-black text-sm hover:bg-blue-500/30"
                                       title="פתיחת דשבורד הנכס ומשם עריכה מלאה בבונה">
                                        🎨 ערוך בבונה
                                    </a>
                                {/if}
                                <form method="POST" action="?/unapprove" use:enhance>
                                    <input type="hidden" name="id" value={ad.id} />
                                    <button type="submit"
                                            class="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 font-black text-sm hover:bg-amber-500/30"
                                            onclick={(e) => { if (!confirm('להוריד את הפרסומת מהאתר ולהחזיר אותה לממתינות?')) e.preventDefault(); }}>
                                        ⏸ הורד מהאתר
                                    </button>
                                </form>
                                {#if canDelete}
                                    <form method="POST" action="?/remove" use:enhance>
                                        <input type="hidden" name="id" value={ad.id} />
                                        <button type="submit"
                                                class="px-4 py-2 rounded-xl bg-red-600/20 border border-red-500/40 text-red-300 font-black text-sm hover:bg-red-600/30"
                                                onclick={(e) => askRemove(e, ad, 'להעביר את הפרסומת לאשפה? אפשר לשחזר אותה משם.')}>
                                            🗑 מחק
                                        </button>
                                    </form>
                                {/if}
                            {:else}
                                <form method="POST" action="?/unreject" use:enhance>
                                    <input type="hidden" name="id" value={ad.id} />
                                    <button type="submit"
                                            class="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 font-black text-sm hover:bg-amber-500/30">
                                        ↩️ החזר לממתינות
                                    </button>
                                </form>
                                {#if canDelete}
                                    <form method="POST" action="?/remove" use:enhance>
                                        <input type="hidden" name="id" value={ad.id} />
                                        <button type="submit"
                                                class="px-4 py-2 rounded-xl bg-red-600/20 border border-red-500/40 text-red-300 font-black text-sm hover:bg-red-600/30"
                                                onclick={(e) => askRemove(e, ad, 'להעביר את הפרסומת לאשפה? אפשר לשחזר אותה משם.')}>
                                            🗑 מחק
                                        </button>
                                    </form>
                                {/if}
                            {/if}
                        </div>
                    {/if}
                </article>
            {/each}
        </div>
    {/if}

    <!-- ============================================================ -->
    <!-- תזמון פרסומות פעילות + תאריכי פקיעה                          -->
    <!-- ============================================================ -->
    <section class="mt-10">
        <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div class="flex items-center gap-2">
                <span class="text-2xl">📅</span>
                <h2 class="text-lg font-black text-white">תזמון פרסומות</h2>
                <span class="text-xs font-bold bg-white/10 text-gray-300 border border-white/20 px-2 py-0.5 rounded-full">{data.schedules.length}</span>
            </div>
            <div class="flex items-center gap-2 text-[10px] md:text-xs">
                <span class="inline-flex items-center gap-1 text-emerald-300"><span class="w-2 h-2 rounded-full bg-emerald-400"></span>פעילה</span>
                <span class="inline-flex items-center gap-1 text-amber-300"><span class="w-2 h-2 rounded-full bg-amber-400"></span>≤ 7 ימים</span>
                <span class="inline-flex items-center gap-1 text-red-300"><span class="w-2 h-2 rounded-full bg-red-400"></span>פגה</span>
                <span class="inline-flex items-center gap-1 text-blue-300"><span class="w-2 h-2 rounded-full bg-blue-400"></span>מושהית</span>
            </div>
        </div>

        <!-- מקרא הרביעיות: רביעייה = המקומות שמתחלפים באותה משבצת בטור (1,5,9,13 וכו׳),
             וכל רביעייה צבועה בצבע שלה. בכל רגע הטור מציג מקום אחד מכל רביעייה -->
        <div class="flex items-center gap-2 mb-3 flex-wrap text-[10px] md:text-xs font-bold text-gray-300">
            <span>כל רביעייה מתחלפת באותה משבצת בטור:</span>
            {#each groupSlotOptions(SLOT_NUMBERS) as grp (grp.letter)}
                <span class="px-2 py-0.5 rounded-full border border-black/20" style="background:{slotOptionBg(grp.nums[0])};color:#111">{grp.letter}׳ · {grp.nums.join(", ")}</span>
            {/each}
            <span class="text-gray-500">א׳ למעלה, ד׳ למטה; בכל רגע מוצג מקום אחד מכל רביעייה</span>
        </div>

        {#if data.schedules.length === 0}
            <div class="text-center py-8 text-gray-500 text-sm italic border border-dashed border-white/10 rounded-2xl">
                אין כרגע פרסומות פעילות באתר
            </div>
        {:else}
            <div class="overflow-x-auto rounded-2xl border border-white/10 bg-white/5">
                <table class="w-full text-sm" dir="rtl">
                    <thead class="bg-white/5">
                        <!-- 4 עמודות בלבד - המידע מוערם בכמה שורות בכל תא, כדי שבדסקטופ
                             הכל ייכנס למסך אחד בלי גלילה אופקית -->
                        <tr class="text-[11px] md:text-xs text-gray-400 uppercase tracking-wide">
                            <th class="text-right font-bold px-2 py-2.5">מקום</th>
                            <th class="text-right font-bold px-2 py-2.5">פרסומת ומפרסם</th>
                            <th class="text-right font-bold px-2 py-2.5">תקופה</th>
                            <th class="text-right font-bold px-2 py-2.5">ניהול</th>
                        </tr>
                    </thead>
                    <tbody>
                        {#each schedulesByDate as s (s.id)}
                            {@const stateColor = s.state === 'paused' ? 'bg-blue-500/15 text-blue-300 border-blue-500/40'
                                : s.state === 'expired' ? 'bg-red-500/15 text-red-300 border-red-500/40'
                                : s.state === 'ending' ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'}
                            {@const stateLabel = s.state === 'paused' ? 'מושהית'
                                : s.state === 'expired' ? 'פגה'
                                : s.state === 'ending' ? 'פגה בקרוב'
                                : 'פעילה'}
                            {@const daysColor = s.state === 'paused' ? 'text-blue-300'
                                : s.daysLeft < 0 ? 'text-red-300'
                                : s.daysLeft <= 7 ? 'text-amber-300'
                                : 'text-emerald-300'}
                            {@const progress = Math.min(100, Math.max(0, ((s.durationDays - Math.max(0, s.daysLeft)) / s.durationDays) * 100))}
                            <!-- מקום מעל 12 (גלישה) מתווסף לבורר כדי שלא ייעלם -->
                            {@const slotOptions = s.slot && !SLOT_NUMBERS.includes(s.slot)
                                ? [...SLOT_NUMBERS, s.slot].sort((a, b) => a - b)
                                : SLOT_NUMBERS}
                            <tr class="border-t border-white/10 hover:bg-white/5">
                                <!-- מספר המקום בטור + העברה ישירה למקום אחר (מקום תפוס - מתחלפות).
                                     פריסה אנכית צרה - כדי שכל הטבלה תיכנס ברוחב המסך בלי גלילה -->
                                <td class="px-2 py-2">
                                    <form method="POST" action="?/setSlot" use:enhance class="flex flex-col items-start gap-1">
                                        <input type="hidden" name="id" value={s.id} />
                                        <div class="flex items-center gap-1">
                                            <span class="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-lg border border-black/20 font-black text-xs whitespace-nowrap"
                                                  style="background:{typeof s.slot === 'number' ? slotOptionBg(s.slot) : '#fff'};color:#111"
                                                  title={typeof s.slot === 'number' ? `רביעייה ${slotGroupLetter(s.slot)}׳ · המשבצת ה${slotPosName(s.slot)} בטור` : ''}>
                                                {typeof s.slot === 'number' ? `${s.slot} · ${slotGroupLetter(s.slot)}׳` : '-'}
                                            </span>
                                            <select name="slot"
                                                    onchange={(e) => onSlotPick(e, s)}
                                                    class="px-1.5 py-1 rounded-lg bg-black/40 border border-white/15 text-white text-[11px] focus:outline-none focus:border-amber-400/50">
                                                <!-- כל רביעייה תחת כותרת משלה - הקשר מספר↔רביעייה קריא במילים,
                                                     לא רק בצבע; מקום תפוס שומר את צבע הרביעייה ומסומן באדום מודגש -->
                                                {#each groupSlotOptions(slotOptions) as grp (grp.letter)}
                                                    <optgroup label="— רביעייה {grp.letter}׳ · המשבצת ה{slotPosName(grp.nums[0])} בטור —">
                                                        {#each grp.nums as n (n)}
                                                            {@const occ = slotOccupants.get(n)}
                                                            {@const takenByOther = !!occ && occ.id !== s.id}
                                                            <option value={n} selected={n === s.slot}
                                                                    style="background:{slotOptionBg(n)};color:{takenByOther ? '#b91c1c' : '#111'};font-weight:{takenByOther ? '700' : '400'}">
                                                                {slotOptionLabel(n, s.id)}
                                                            </option>
                                                        {/each}
                                                    </optgroup>
                                                {/each}
                                            </select>
                                        </div>
                                        <button type="submit"
                                                onclick={(e) => confirmSlotMove(e, s)}
                                                class="px-2 py-1 rounded-lg bg-purple-500/20 border border-purple-500/40 text-purple-200 text-[11px] font-black hover:bg-purple-500/30 whitespace-nowrap"
                                                title="העבר למקום שנבחר; מקום תפוס - תתבקש לאשר החלפה בין השתיים">
                                            ⇄ העבר
                                        </button>
                                        {#if slotWarning[s.id]}
                                            <span class="text-[10px] font-bold text-amber-300 leading-snug max-w-[150px]">
                                                ⚠ {slotWarning[s.id]}
                                            </span>
                                        {/if}
                                    </form>
                                    <!-- שכפל פרסומת (סופר-אדמין): אותה פרסומת גם במקומות נוספים - למשל
                                         2 ו-6, כך שהיא נשארת באותו גובה ולא מתחלפת בסבב.
                                         תג ⧉ = שכפול קיים; לחיצה עליו מבטלת אותו -->
                                    {#if isSuperAdmin}
                                        {@const dup = dupOptions(s)}
                                        <div class="mt-1 flex flex-wrap items-center gap-1 max-w-[200px]">
                                            {#each s.extraSlots ?? [] as n (n)}
                                                <form method="POST" action="?/removeExtraSlot" use:enhance>
                                                    <input type="hidden" name="id" value={s.id} />
                                                    <input type="hidden" name="slot" value={n} />
                                                    <button type="submit"
                                                            class="inline-flex h-6 items-center gap-1 rounded-lg border border-black/20 px-1.5 text-[11px] font-black whitespace-nowrap hover:opacity-80"
                                                            style="background:{slotOptionBg(n)};color:#111"
                                                            title="שכפול במקום {n} (המשבצת ה{slotPosName(n)} בטור) - לחיצה מבטלת את השכפול">
                                                        ⧉ {n} · {slotGroupLetter(n)}׳ <span class="text-red-700">✕</span>
                                                    </button>
                                                </form>
                                            {/each}
                                            {#if dup.same.length + dup.rest.length > 0}
                                                <form class="flex-1 min-w-[110px]" method="POST" action="?/addExtraSlot" use:enhance>
                                                    <input type="hidden" name="id" value={s.id} />
                                                    <select name="slot" aria-label="שכפל פרסומת"
                                                            onchange={(e) => e.currentTarget.form?.requestSubmit()}
                                                            class="h-7 w-full rounded-lg border border-sky-500/40 bg-sky-500/15 px-1.5 text-[11px] font-black text-sky-200 focus:border-sky-400/60 focus:outline-none">
                                                        <option value="" selected disabled>⧉ שכפל פרסומת</option>
                                                        {#if dup.same.length > 1}
                                                            <option value="same" style="background:#fff;color:#111;font-weight:700">
                                                                ★ קבועה בכל הסבב ({dup.same.join(', ')})
                                                            </option>
                                                        {/if}
                                                        {#if dup.same.length > 0}
                                                            <optgroup label="★ אותו גובה בטור">
                                                                {#each dup.same as n (n)}
                                                                    <option value={n} style="background:{slotOptionBg(n)};color:#111">{n} · {slotPosName(n)}</option>
                                                                {/each}
                                                            </optgroup>
                                                        {/if}
                                                        <optgroup label="מקומות פנויים אחרים">
                                                            {#each dup.rest as n (n)}
                                                                <option value={n} style="background:{slotOptionBg(n)};color:#111">{n} · {slotPosName(n)}</option>
                                                            {/each}
                                                        </optgroup>
                                                    </select>
                                                </form>
                                            {/if}
                                        </div>
                                    {/if}
                                </td>
                                <!-- פרסומת + מפרסם + סטטוס בתא אחד, מוערמים.
                                     ריחוף על הכותרת = תצוגה מקדימה צפה; הקשה = מודאל עם הכרטיס עצמו -->
                                <td class="px-2 py-2">
                                    <button type="button"
                                            onmouseenter={(e) => openHoverPreview(e, s.id)}
                                            onmouseleave={() => hoverPreview = null}
                                            onclick={() => { hoverPreview = null; modalPreviewId = s.id; }}
                                            title="תצוגה מקדימה של הפרסומת כפי שהיא מוצגת באתר"
                                            class="font-bold text-white line-clamp-2 break-words max-w-[160px] leading-snug text-right cursor-pointer underline decoration-dotted decoration-white/30 underline-offset-2 hover:text-amber-300">
                                        {s.title}
                                    </button>
                                    <div class="text-xs text-gray-300 truncate max-w-[160px] mt-0.5">{s.advertiserName || '-'}</div>
                                    <div class="text-[10px] text-gray-500 truncate max-w-[160px]">{s.advertiserEmail}</div>
                                    <span class="inline-block mt-1 text-[11px] font-black border px-2 py-0.5 rounded-full whitespace-nowrap {stateColor}">{stateLabel}</span>
                                </td>
                                <!-- כל נתוני הזמן בתא אחד: פורסם, פג, וכמה נותר מתוך המשך -->
                                <td class="px-2 py-2 text-xs leading-relaxed whitespace-nowrap">
                                    <div class="text-gray-300">פורסם: {fmtDay(s.publishedAt)} <span class="text-[10px] text-gray-500">{fmtTime(s.publishedAt)}</span></div>
                                    <div class="text-gray-300">פג: {fmtDay(s.expiresAt)} <span class="text-[10px] text-gray-500">{fmtTime(s.expiresAt)}</span></div>
                                    <div class="font-black {daysColor} mt-0.5">
                                        {s.daysLeft < 0 ? `${-s.daysLeft}- ימים` : `${s.daysLeft} ימים`}
                                        <span class="font-bold text-gray-500 text-[10px]">מתוך {s.durationDays}</span>
                                    </div>
                                    <div class="mt-1 h-1.5 w-24 rounded-full bg-white/10 overflow-hidden">
                                        <div class="h-full {s.state === 'expired' ? 'bg-red-400' : s.state === 'ending' ? 'bg-amber-400' : 'bg-emerald-400'}"
                                             style="width: {progress}%"></div>
                                    </div>
                                </td>
                                <!-- ניהול הפרסומת ישירות מהשורה: קציבת תקופה, השהיה, הורדה, מחיקה.
                                     רוחב מוגבל - הכפתורים נערמים בשתי שורות במקום להרחיב את הטבלה -->
                                <td class="px-2 py-2">
                                    <div class="grid grid-cols-3 gap-1 w-[210px]">
                                        <!-- פותח את חלון הקציבה: פרטי תשלום ותאריכים + שינוי תקופה/תפוגה.
                                             שמור לסופר-אדמין (כמו המחיקה) - אדמין רגיל לא רואה את הכפתור -->
                                        {#if canDelete}
                                            <button type="button"
                                                    onclick={() => durationModal = s}
                                                    class="h-7 w-full inline-flex items-center justify-center px-1 rounded-lg bg-blue-500/20 border border-blue-500/40 text-blue-200 text-[11px] font-black hover:bg-blue-500/30 whitespace-nowrap"
                                                    title="פרטי התקופה והתשלום + שינוי תקופה או תאריך תפוגה">
                                                ⏱ קצוב
                                            </button>
                                        {/if}

                                        {#if s.state === 'paused'}
                                            <form method="POST" action="?/resume" use:enhance>
                                                <input type="hidden" name="id" value={s.id} />
                                                <button type="submit"
                                                        class="h-7 w-full inline-flex items-center justify-center px-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[11px] font-black hover:bg-emerald-500/30 whitespace-nowrap"
                                                        title="הימים השמורים נספרים מהיום">
                                                    ▶ המשך
                                                </button>
                                            </form>
                                        {:else}
                                            <form method="POST" action="?/pause" use:enhance>
                                                <input type="hidden" name="id" value={s.id} />
                                                <button type="submit"
                                                        class="h-7 w-full inline-flex items-center justify-center px-1 rounded-lg bg-white/10 border border-white/20 text-gray-200 text-[11px] font-black hover:bg-white/20 whitespace-nowrap"
                                                        title="יורדת מהאתר ושומרת את הימים שנותרו"
                                                        onclick={(e) => { if (!confirm('להשהות את הפרסומת? היא תרד מהאתר והימים שנותרו יישמרו לה.')) e.preventDefault(); }}>
                                                    ⏸ השהה
                                                </button>
                                            </form>
                                        {/if}

                                        <form method="POST" action="?/unapprove" use:enhance>
                                            <input type="hidden" name="id" value={s.id} />
                                            <button type="submit"
                                                    class="h-7 w-full inline-flex items-center justify-center px-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px] font-black hover:bg-amber-500/25 whitespace-nowrap"
                                                    title="חוזרת לתור האישורים"
                                                    onclick={(e) => { if (!confirm('להוריד את הפרסומת מהאתר ולהחזיר אותה לממתינות?')) e.preventDefault(); }}>
                                                ⤴ הורד
                                            </button>
                                        </form>

                                        {#if canDelete}
                                            <form method="POST" action="?/remove" use:enhance>
                                                <input type="hidden" name="id" value={s.id} />
                                                <button type="submit"
                                                        class="h-7 w-full inline-flex items-center justify-center px-1 rounded-lg bg-red-600/20 border border-red-500/40 text-red-300 text-[11px] font-black hover:bg-red-600/30 whitespace-nowrap"
                                                        onclick={(e) => askRemove(e, approvedById.get(s.id), `להעביר את "${s.title}" לאשפה? אפשר לשחזר אותה משם.`)}>
                                                    🗑 מחק
                                                </button>
                                            </form>
                                        {/if}
                                    </div>
                                </td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {/if}

        {#if data.reminderRun?.sent > 0}
            <p class="mt-2 text-[11px] text-emerald-300/80 italic">
                ✉️ נשלחו {data.reminderRun.sent} תזכורות אוטומטיות למפרסמים בטעינה זו.
            </p>
        {/if}
    </section>

    {#snippet trashRows()}
        <div class="grid gap-2">
            {#each trash as t (t.id)}
                <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                    <div class="flex min-w-0 flex-col gap-0.5">
                        <button type="button" onclick={() => openTrashPreview(t)} title="תצוגה מקדימה של הפרסומת"
                                class="text-right text-sm font-black text-white hover:text-amber-300">{t.title}</button>
                        <span class="flex items-center gap-1.5 text-xs text-gray-400">
                            <span class="rounded-full px-2 py-0.5 text-[11px] font-black
                                         {t.kind === 'deleted' ? 'bg-red-500/15 text-red-300' : 'bg-amber-500/15 text-amber-300'}">{t.kind === 'deleted' ? 'נמחקה' : 'פג התוקף'}</span>
                            {fmtDay(t.at)} · {t.advertiserName}
                        </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        {#if t.kind === 'deleted'}
                            {#if canDelete}
                                <form method="POST" action="?/restore" use:enhance>
                                    <input type="hidden" name="id" value={t.id} />
                                    <button type="submit" class="px-3 py-1.5 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-500" title="חזרה למצב שלפני המחיקה">♻ שחזר</button>
                                </form>
                                <form method="POST" action="?/purge" use:enhance>
                                    <input type="hidden" name="id" value={t.id} />
                                    <button type="submit" class="px-3 py-1.5 rounded-xl text-xs font-black border border-red-500/40 bg-red-600/20 text-red-300 hover:bg-red-600/30"
                                            onclick={(e) => { if (!confirm(`למחוק לצמיתות את "${t.title}"? אין דרך חזרה.`)) e.preventDefault(); }}>✕ מחק לצמיתות</button>
                                </form>
                            {/if}
                        {:else}
                            <form method="POST" action="?/approve" use:enhance>
                                <input type="hidden" name="id" value={t.id} />
                                <button type="submit" class="px-3 py-1.5 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-500" title="פרסום מחדש לתקופה חדשה מהיום, באותו מקום בטור">♻ חדש</button>
                            </form>
                            {#if canDelete}
                                <form method="POST" action="?/remove" use:enhance>
                                    <input type="hidden" name="id" value={t.id} />
                                    <button type="submit" class="px-3 py-1.5 rounded-xl text-xs font-black border border-white/10 bg-white/5 text-gray-300 hover:bg-white/10" title="העברה לאשפה — אפשר לשחזר"
                                            onclick={(e) => askRemove(e, (data.approved as any[]).find((a) => a.id === t.id))}>🗑 מחק</button>
                                </form>
                            {/if}
                        {/if}
                    </div>
                </div>
            {/each}
        </div>
        {#if trashPreview}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4" role="presentation"
                 onclick={() => (trashPreview = null)}>
                <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                <div class="my-auto flex flex-col items-center gap-3" role="dialog" aria-modal="true" aria-label="תצוגה מקדימה של הפרסומת"
                     tabindex="-1" onclick={(e) => e.stopPropagation()}>
                    <AdCardPreview ad={trashPreview} />
                    <button type="button" class="px-3 py-1.5 rounded-xl text-xs font-black border border-white/15 bg-white/10 text-gray-200 hover:text-white"
                            onclick={() => (trashPreview = null)}>✕ סגור</button>
                </div>
            </div>
        {/if}
    {/snippet}

    <!-- ============================================================ -->
    <!-- אשפה - קומה מתקפלת: כל המחוקים + שחזור                      -->
    <!-- ============================================================ -->
    <section class="mt-6">
        <button type="button" onclick={() => (trashOpen = !trashOpen)} aria-expanded={trashOpen}
                class="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-right hover:bg-white/10">
            <span class="text-xl">🗑</span>
            <h2 class="text-base font-black text-white">אשפה</h2>
            <span class="text-xs font-bold bg-white/10 text-gray-300 border border-white/20 px-2 py-0.5 rounded-full">{trash.length}</span>
            <span class="mr-auto text-gray-400 text-xs">{trashOpen ? '▲' : '▼'}</span>
        </button>
        {#if trashOpen}
            <div class="mt-2">
                {#if trash.length === 0}
                    <div class="text-center py-6 text-gray-500 text-sm italic border border-dashed border-white/10 rounded-2xl">האשפה ריקה</div>
                {:else}
                    {@render trashRows()}
                {/if}
            </div>
        {/if}
    </section>

    <!-- ============================================================ -->
    <!-- מפרסמים - קיבוץ לפי אימייל                                  -->
    <!-- ============================================================ -->
    <section class="mt-10 mb-12">
        <div class="flex items-center gap-2 mb-3">
            <span class="text-2xl">👤</span>
            <h2 class="text-lg font-black text-white">מפרסמים</h2>
            <span class="text-xs font-bold bg-white/10 text-gray-300 border border-white/20 px-2 py-0.5 rounded-full">{data.advertisers.length}</span>
        </div>

        {#if data.advertisers.length === 0}
            <div class="text-center py-8 text-gray-500 text-sm italic border border-dashed border-white/10 rounded-2xl">
                עוד אין מפרסמים במערכת
            </div>
        {:else}
            <div class="overflow-x-auto rounded-2xl border border-white/10 bg-white/5">
                <table class="w-full text-sm" dir="rtl">
                    <thead class="bg-white/5">
                        <tr class="text-[11px] md:text-xs text-gray-400 uppercase tracking-wide">
                            <th class="text-right font-bold px-3 py-2.5">שם</th>
                            <th class="text-right font-bold px-3 py-2.5 hidden md:table-cell">חברה</th>
                            <th class="text-right font-bold px-3 py-2.5 hidden md:table-cell">עיר/כתובת</th>
                            <th class="text-right font-bold px-3 py-2.5 hidden lg:table-cell">טלפון</th>
                            <th class="text-right font-bold px-3 py-2.5">סך תשלום</th>
                            <th class="text-right font-bold px-3 py-2.5">פרסומות</th>
                            <th class="text-right font-bold px-3 py-2.5">פעילות</th>
                            <th class="text-right font-bold px-3 py-2.5 hidden md:table-cell">סוג</th>
                        </tr>
                    </thead>
                    <tbody>
                        {#each data.advertisers as a (a.key)}
                            <tr class="border-t border-white/10 hover:bg-white/5">
                                <td class="px-3 py-2 font-bold text-white">
                                    <div class="truncate max-w-[160px]">{a.name || '-'}</div>
                                    <div class="text-[10px] text-gray-500 truncate max-w-[160px]">{a.email}</div>
                                </td>
                                <td class="px-3 py-2 text-gray-300 hidden md:table-cell truncate max-w-[160px]">{a.companyName || '-'}</td>
                                <td class="px-3 py-2 text-gray-300 hidden md:table-cell truncate max-w-[160px]">{a.address || '-'}</td>
                                <td class="px-3 py-2 text-gray-300 hidden lg:table-cell whitespace-nowrap">{a.phone || '-'}</td>
                                <td class="px-3 py-2 font-black text-emerald-300 whitespace-nowrap">
                                    {a.totalPaid > 0 ? `₪${a.totalPaid.toLocaleString('he-IL')}` : '-'}
                                </td>
                                <td class="px-3 py-2 text-gray-300">{a.adsCount}</td>
                                <td class="px-3 py-2 {a.activeCount > 0 ? 'text-emerald-300 font-black' : 'text-gray-500'}">{a.activeCount}</td>
                                <td class="px-3 py-2 hidden md:table-cell">
                                    {#if a.isReturning}
                                        <span class="text-[11px] font-black bg-purple-500/15 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-full whitespace-nowrap">🔁 חוזר</span>
                                    {:else}
                                        <span class="text-[11px] font-black bg-blue-500/15 text-blue-300 border border-blue-500/40 px-2 py-0.5 rounded-full whitespace-nowrap">חדש</span>
                                    {/if}
                                </td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {/if}
    </section>

    <!-- תצוגה מקדימה צפה בריחוף על כותרת בטבלת התזמון (דסקטופ בלבד) -->
    {#if hoverPreview}
        {@const pAd = approvedById.get(hoverPreview.id)}
        {#if pAd}
            <div class="fixed z-40 pointer-events-none drop-shadow-2xl hidden md:block"
                 style="left:{hoverPreview.x}px; top:{hoverPreview.y}px">
                <AdCardPreview ad={pAd} />
            </div>
        {/if}
    {/if}

    <!-- מודאל תצוגה מקדימה בהקשה על הכותרת (נייד ודסקטופ) -->
    {#if modalPreviewId}
        {@const mAd = approvedById.get(modalPreviewId)}
        {#if mAd}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
                 role="presentation"
                 onclick={() => modalPreviewId = null}>
                <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                <div class="flex flex-col items-center gap-3 my-auto"
                     role="dialog" aria-modal="true" aria-label="תצוגה מקדימה של הפרסומת" tabindex="-1"
                     onclick={(e) => e.stopPropagation()}>
                    <AdCardPreview ad={mAd} />
                    <div class="flex items-center gap-2">
                        <a href={`/ads/${mAd.id}`} target="_blank" rel="noopener"
                           class="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs font-black hover:bg-amber-500/30">
                            פתח דף נחיתה
                        </a>
                        <button type="button" onclick={() => modalPreviewId = null}
                                class="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-gray-200 text-xs font-black hover:bg-white/20">
                            ✕ סגור
                        </button>
                    </div>
                </div>
            </div>
        {/if}
    {/if}
</div>

<!-- חלון הקציבה: כל מה שצריך לדעת על התקופה והתשלום של הפרסומת,
     ושתי דרכי שינוי - מסלול ימים (נספר מיום הפרסום) או תאריך תפוגה שרירותי -->
{#if durationModal}
    {@const m = durationModal}
    {@const plan = planFor(m.requestedDurationDays)}
    {@const mDurOptions = DURATION_OPTIONS.includes(m.durationDays)
        ? DURATION_OPTIONS
        : [...DURATION_OPTIONS, m.durationDays].sort((a, b) => a - b)}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
         role="presentation"
         onclick={() => durationModal = null}>
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div class="w-full max-w-md my-auto rounded-2xl border border-white/15 bg-slate-900 p-5 shadow-2xl"
             role="dialog" aria-modal="true" aria-label="קציבת תקופת פרסום" tabindex="-1"
             onclick={(e) => e.stopPropagation()}>
            <div class="flex items-start justify-between gap-2 mb-3">
                <h3 class="text-base font-black text-white leading-snug">⏱ קציבת תקופה - {m.title}</h3>
                <button type="button" onclick={() => durationModal = null}
                        class="px-2 py-1 rounded-lg bg-white/10 border border-white/20 text-gray-200 text-xs font-black hover:bg-white/20 shrink-0">
                    ✕
                </button>
            </div>

            <!-- מה המפרסם שילם ומתי - כל הנתונים במקום אחד -->
            <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs mb-4">
                <dt class="text-gray-500 font-bold">מפרסם</dt>
                <dd class="text-gray-200 font-bold">{m.advertiserName || '-'}
                    {#if m.advertiserEmail}<span class="text-gray-500 font-normal">· {m.advertiserEmail}</span>{/if}
                </dd>
                <dt class="text-gray-500 font-bold">מסלול שנרכש</dt>
                <dd class="text-gray-200 font-bold">{plan.label} - {plan.price} ₪</dd>
                <dt class="text-gray-500 font-bold">סטטוס תשלום</dt>
                <dd class="font-black {m.payment === 'code' ? 'text-emerald-300' : 'text-amber-300'}">
                    {m.payment === 'code' ? '✓ שולם (אושר בקוד)' : '⏳ לתיאום מול המפרסם'}
                </dd>
                <dt class="text-gray-500 font-bold">הוגש</dt>
                <dd class="text-gray-200">{fmtDay(m.submittedAt)} <span class="text-gray-500">{fmtTime(m.submittedAt)}</span></dd>
                <dt class="text-gray-500 font-bold">פורסם</dt>
                <dd class="text-gray-200">{fmtDay(m.publishedAt)} <span class="text-gray-500">{fmtTime(m.publishedAt)}</span></dd>
                <dt class="text-gray-500 font-bold">פג בתאריך</dt>
                <dd class="text-gray-200">{fmtDay(m.expiresAt)} <span class="text-gray-500">{fmtTime(m.expiresAt)}</span></dd>
                <dt class="text-gray-500 font-bold">נותרו</dt>
                <dd class="font-black {m.state === 'paused' ? 'text-blue-300' : m.daysLeft < 0 ? 'text-red-300' : m.daysLeft <= 7 ? 'text-amber-300' : 'text-emerald-300'}">
                    {m.daysLeft < 0 ? `${-m.daysLeft}- ימים` : `${m.daysLeft} ימים`}
                    <span class="text-gray-500 font-bold">מתוך {m.durationDays}</span>
                    {#if m.state === 'paused'}<span class="text-blue-300">(מושהית)</span>{/if}
                </dd>
            </dl>

            <!-- דרך 1: קציבה במסלול ימים, נספרת מיום הפרסום -->
            <form method="POST" action="?/setDuration" use:enhance={closeOnSubmit}
                  class="flex items-center gap-2 mb-2">
                <input type="hidden" name="id" value={m.id} />
                <label class="text-xs font-bold text-gray-400 shrink-0" for="dur-days">תקופה מיום הפרסום</label>
                <select id="dur-days" name="days"
                        class="flex-1 px-2 py-1.5 rounded-lg bg-black/40 border border-white/15 text-white text-xs focus:outline-none focus:border-amber-400/50">
                    {#each mDurOptions as d (d)}
                        <option value={d} selected={d === m.durationDays} style="background:#fff;color:#111">{d} ימים</option>
                    {/each}
                </select>
                <button type="submit"
                        class="px-3 py-1.5 rounded-lg bg-blue-500/20 border border-blue-500/40 text-blue-200 text-xs font-black hover:bg-blue-500/30 whitespace-nowrap">
                    קצוב
                </button>
            </form>

            <!-- דרך 2: תאריך תפוגה שרירותי - הפרסומת יורדת בסוף היום שנבחר -->
            <form method="POST" action="?/setExpiry" use:enhance={closeOnSubmit}
                  class="flex items-center gap-2">
                <input type="hidden" name="id" value={m.id} />
                <label class="text-xs font-bold text-gray-400 shrink-0" for="dur-date">או תאריך תפוגה</label>
                <input id="dur-date" type="date" name="expires" required value={toDateInput(m.expiresAt)}
                       class="flex-1 px-2 py-1 rounded-lg bg-black/40 border border-white/15 text-white text-xs focus:outline-none focus:border-amber-400/50" />
                <button type="submit"
                        class="px-3 py-1.5 rounded-lg bg-purple-500/20 border border-purple-500/40 text-purple-200 text-xs font-black hover:bg-purple-500/30 whitespace-nowrap">
                    קבע תאריך
                </button>
            </form>
            <p class="mt-3 text-[10px] text-gray-500 leading-snug">
                קציבה במסלול נספרת מיום הפרסום, ולכן מסלול קצר מהזמן שכבר עבר מוריד את הפרסומת מיד.
                תאריך ידני קובע את התפוגה לסוף היום שנבחר - גם אחורה (הורדה מיידית) וגם קדימה.
            </p>
        </div>
    </div>
{/if}

<!-- "מחק": חלון אישור עם כרטיס הפרסומת שנמחקת -->
{#if removeAsk}
    <AdRemoveDialog ad={removeAsk.ad} onremove={finishRemove} onclose={() => (removeAsk = null)} />
{/if}

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') { modalPreviewId = null; hoverPreview = null; durationModal = null; } }} />
