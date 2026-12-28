<script lang="ts">
    // קיצורי דרך מכפתור הפרופיל בנייד: לוחצים, ובלי להרים מורידים את האצבע - נפתח תפריט.
    // הרמה מעל שורה בוחרת אותה; הרמה במקום אחר משאירה את התפריט פתוח להקשה.
    // הקשה רגילה על הכפתור לא משתנה. קובץ זהה בכל אתרי הרשת: ההבדלים רק ב-props.
    import { onMount } from 'svelte';
    import { afterNavigate } from '$app/navigation';

    type Item = { href: string; icon: string; label: string; reload?: boolean };
    type View = { icon: string; label: string; on?: boolean; pick: () => void };

    let {
        items: base = [],
        adminItems = [],
        userToggle = undefined,
        views: custom = [],
        viewsTitle = 'החלפת חיבור / תצוגה:',
        selector = 'header a[href^="/profile"]',
        back = undefined,
        backLabel = '👻 תצוגת אורח · חזרה לניהול',
    }: {
        items?: Item[];
        /** מוצגים רק כשהצופה מנהל/ת (לפי userToggle) */
        adminItems?: Item[];
        /** אתרים עם מתג "משתמש רגיל" (ViewAsUser): admin ידוע מראש, או uid ונשאל את /api/view-as */
        userToggle?: { admin?: boolean; uid?: string | number | null; superAdmin?: boolean; guest?: boolean };
        views?: View[];
        viewsTitle?: string;
        selector?: string;
        back?: () => void;
        backLabel?: string;
    } = $props();

    let pos = $state<{ top: number; left: number } | null>(null);
    let menuEl = $state<HTMLElement | null>(null);
    let hot = $state('');

    // מצב התצוגה מהעוגייה: '1' משתמש רגיל | 'admin' סופר-אדמין כאדמין | 'guest' אורח
    let mode = $state('');
    let asked = $state({ admin: false, superAdmin: false });
    let wasSuper = $state(false);
    const isAdmin = $derived(userToggle?.admin || asked.admin || mode === 'admin');
    const isSuper = $derived(userToggle?.superAdmin || asked.superAdmin || (!!mode && wasSuper));

    $effect(() => {
        if (!userToggle) return;
        mode = document.cookie.match(/(?:^|;\s*)view_as_user=(1|admin|guest)(?:;|$)/)?.[1] ?? '';
        wasSuper = localStorage.getItem('pqm_super') === '1';
        const id = userToggle.uid ? String(userToggle.uid) : '';
        if (userToggle.admin !== undefined || !id) return;
        const key = `pqm:${id}:${mode}`;
        (async () => {
            try {
                let hit = sessionStorage.getItem(key);
                if (hit === null) {
                    const res = await fetch('/api/view-as');
                    hit = res.ok ? await res.text() : '{}';
                    sessionStorage.setItem(key, hit);
                }
                const out = JSON.parse(hit);
                asked = { admin: !!out.admin, superAdmin: !!out.superAdmin };
            } catch {
                /* בלי רשת - בלי אפשרויות ניהול */
            }
        })();
    });

    function setMode(next: '' | '1' | 'admin' | 'guest') {
        if (isSuper) localStorage.setItem('pqm_super', '1');
        else localStorage.removeItem('pqm_super');
        document.cookie = `view_as_user=${next}; path=/; max-age=${next ? 86400 : 0}; SameSite=Lax`;
        const closed = next === 'guest' || (next === '1' && /^\/(admin|dashboard)(\/|$)/.test(location.pathname));
        if (closed) location.href = '/';
        else location.reload();
    }

    const items = $derived(isAdmin && mode !== '1' ? [...base, ...adminItems] : base);
    const views = $derived.by<View[]>(() => {
        if (custom.length || !userToggle || !(isAdmin || mode)) return custom;
        return [
            ...(isSuper ? [{ icon: '👑', label: 'התחבר כסופר אדמין', on: !mode, pick: () => setMode('') }] : []),
            { icon: '🛡️', label: 'התחבר כאדמין', on: isSuper ? mode === 'admin' : !mode, pick: () => setMode(isSuper ? 'admin' : '') },
            { icon: '👤', label: 'התחבר כמשתמש מחובר', on: mode === '1', pick: () => setMode('1') },
            ...(userToggle.guest ? [{ icon: '👻', label: 'הכנס כאורח', pick: () => setMode('guest') }] : []),
        ];
    });
    // אורח לא רואה את כפתור הפרופיל, ולכן הדרך חזרה היא כפתור צף
    const goBack = $derived(back ?? (userToggle?.guest && mode === 'guest' ? () => setMode('') : undefined));

    const PULL = 22; // כמה האצבע צריכה לרדת כדי לפתוח

    afterNavigate(() => (pos = null));

    // בלי זה הדפדפן גולל / מרענן את הדף תוך כדי הגרירה, ובלחיצה ארוכה קופץ תפריט שלו
    $effect(() => {
        if (!items.length) return;
        const style = document.createElement('style');
        const list = selector.split(',');
        const rule = list.map((s) => `${s}, ${s} *`).join(', ');
        style.textContent = `@media (pointer: coarse) { ${rule} { touch-action: none; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; } }`;
        document.head.appendChild(style);
        return () => style.remove();
    });

    const rowAt = (t: Touch) =>
        (document.elementFromPoint(t.clientX, t.clientY)?.closest('[data-pqm]') ?? null) as HTMLElement | null;

    onMount(() => {
        let from: { x: number; y: number; el: Element } | null = null;
        let pulled = false;
        // בחירה בהרמה רק אחרי שהאצבע המשיכה עוד אחרי הפתיחה, שלא תיבחר שורה בטעות
        let openedAt = 0;
        let armed = false;

        const start = (e: TouchEvent) => {
            const target = e.target as Element;
            if (pos && !menuEl?.contains(target)) pos = null;
            from = null;
            pulled = false;
            armed = false;
            if (!items.length || e.touches.length !== 1) return;
            const el = target.closest?.(selector);
            if (el) from = { x: e.touches[0].clientX, y: e.touches[0].clientY, el };
        };
        const move = (e: TouchEvent) => {
            if (!from) return;
            const t = e.touches[0];
            const dy = t.clientY - from.y;
            if (!pulled && dy > PULL && dy > Math.abs(t.clientX - from.x)) {
                pulled = true;
                openedAt = t.clientY;
                const r = from.el.getBoundingClientRect();
                const width = Math.min(236, window.innerWidth - 16);
                pos = {
                    top: r.bottom + 6,
                    left: Math.max(8, Math.min(r.left + r.width / 2 - width / 2, window.innerWidth - width - 8)),
                };
                navigator.vibrate?.(12);
            }
            if (!pulled) return;
            armed ||= t.clientY - openedAt > 24;
            hot = armed ? (rowAt(t)?.dataset.pqm ?? '') : '';
        };
        const end = (e: TouchEvent) => {
            const wasPulled = pulled;
            from = null;
            pulled = false;
            hot = '';
            if (!wasPulled) return;
            e.preventDefault(); // שלא תיחשב גם כהקשה על כפתור הפרופיל
            if (armed) rowAt(e.changedTouches[0])?.click();
        };
        const cancel = () => {
            from = null;
            pulled = false;
            hot = '';
        };
        const noContext = (e: Event) => {
            if (from) e.preventDefault();
        };

        const passive = { capture: true, passive: true };
        document.addEventListener('touchstart', start, passive);
        document.addEventListener('touchmove', move, passive);
        document.addEventListener('touchend', end, { capture: true, passive: false });
        document.addEventListener('touchcancel', cancel, passive);
        document.addEventListener('contextmenu', noContext, true);
        return () => {
            document.removeEventListener('touchstart', start, true);
            document.removeEventListener('touchmove', move, true);
            document.removeEventListener('touchend', end, true);
            document.removeEventListener('touchcancel', cancel, true);
            document.removeEventListener('contextmenu', noContext, true);
        };
    });
</script>

{#if pos}
    <div
        class="pqm"
        role="menu"
        dir="rtl"
        data-no-edit
        bind:this={menuEl}
        style="top:{pos.top}px;left:{pos.left}px;max-height:calc(100dvh - {pos.top + 8}px)"
    >
        {#each items as item, i (item.href + item.label)}
            <a
                role="menuitem"
                class="row"
                class:hot={hot === `i${i}`}
                data-pqm="i{i}"
                href={item.href}
                data-sveltekit-reload={item.reload ? '' : undefined}
                onclick={() => (pos = null)}
            >
                <span aria-hidden="true">{item.icon}</span><span class="lbl">{item.label}</span>
            </a>
        {/each}
        {#if views.length}
            <p class="head">{viewsTitle}</p>
            {#each views as v, i (v.label)}
                <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={!!v.on}
                    class="row"
                    class:on={v.on}
                    class:hot={hot === `v${i}`}
                    data-pqm="v{i}"
                    onclick={() => {
                        pos = null;
                        if (!v.on) v.pick();
                    }}
                >
                    <span aria-hidden="true">{v.icon}</span><span class="lbl">{v.label}</span>
                    {#if v.on}<span aria-hidden="true">✓</span>{/if}
                </button>
            {/each}
        {/if}
        <!-- התראות לטלפון: push-client.js מצייר כאן הפעלה / כיבוי -->
        <gf-push></gf-push>
    </div>
{/if}

{#if goBack}
    <button type="button" class="back" dir="rtl" onclick={goBack}>{backLabel}</button>
{/if}

<style>
    .pqm {
        position: fixed;
        z-index: 10000;
        width: min(236px, calc(100vw - 16px));
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 5px;
        text-align: right;
        background: #fff8f1;
        border: 1px solid rgba(236, 72, 153, 0.35);
        border-radius: 14px;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.35);
        animation: pqm-in 0.14s ease-out;
        user-select: none;
        -webkit-user-select: none;
    }
    @keyframes pqm-in {
        from { opacity: 0; transform: translateY(-6px); }
        to { opacity: 1; transform: none; }
    }
    .row {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        margin: 0;
        padding: 7px 9px;
        font: inherit;
        font-size: 13px;
        font-weight: 700;
        line-height: 1.35;
        color: #1e293b;
        text-align: start;
        text-decoration: none;
        background: none;
        border: 0;
        border-radius: 9px;
        cursor: pointer;
    }
    .row.on { background: rgba(245, 158, 11, 0.18); color: #78350f; }
    .row.hot,
    .row:active { background: rgba(236, 72, 153, 0.18); }
    .lbl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .head {
        margin: 4px 0 2px;
        padding: 5px 9px 0;
        font-size: 11px;
        font-weight: 800;
        color: #b45309;
        border-top: 1px solid rgba(236, 72, 153, 0.25);
    }
    gf-push { margin-top: 5px; font-size: 13px; color: #1e293b; }
    .back {
        position: fixed;
        bottom: 10px;
        left: 10px;
        z-index: 9999;
        padding: 6px 12px;
        font: inherit;
        font-size: 12px;
        font-weight: 700;
        color: #fde68a;
        background: rgba(69, 46, 3, 0.94);
        border: 1px solid rgba(251, 191, 36, 0.7);
        border-radius: 999px;
        cursor: pointer;
    }
</style>
