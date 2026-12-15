<script lang="ts">
    // "צפה כ…" למנהלים — קובץ זהה בכל אתרי הרשת (המקור: ~/.claude/patterns/view-as/ViewAsUser.svelte).
    // שני מצבים בלבד: "גולש מחובר" (חשבון משותף אמיתי "גולש לדוגמה", בלי תפקידים ובלי תוכן) ו"אורח" (בלי סשן).
    // השרת מחליף את הסשן עצמו, לכן כל האתר נראה בדיוק כמו אצל חבר/ה רגיל/ה או מבקר/ת, לקריאה בלבד.
    // כאן רק הבחירה והפס הצף. השרת: /api/view-as (חוזה ב-~/.claude/patterns/view-as.md).
    // עוגיית view_as_on (קריאה) = צפייה פעילה. תפריט אחר פותח את הבחירה עם: dispatchEvent(new Event('view-as:open'))
    let { admin = undefined, uid = '' }: { admin?: boolean; uid?: string | number | null } = $props();

    type Mode = 'member' | 'guest';
    type State = { admin: boolean; viewAs: { mode: Mode; name: string } | null };

    let st = $state<State | null>(null);
    let panel = $state(false);
    let busy = $state(false);
    let err = $state('');

    const viewing = () => /(?:^|;\s*)view_as_on=/.test(document.cookie);

    async function loadState(): Promise<void> {
        try {
            const res = await fetch('/api/view-as');
            const out = res.ok ? await res.json() : null;
            st = out?.success ? { admin: !!out.admin, viewAs: out.viewAs ?? null } : null;
        } catch {
            st = null; // בלי רשת — בלי פס
        }
    }

    $effect(() => {
        const id = uid ? String(uid) : '';
        // מבקר אנונימי בלי צפייה פעילה — אין מה לשאול (בלי בקשה לשרת בכל דף)
        if (!viewing() && (admin === false || (!id && admin === undefined))) return;
        // משתמש/ת רגיל/ה — פעם אחת ללשונית
        const key = `vau3:${id}`;
        if (!viewing() && admin === undefined && sessionStorage.getItem(key) === '0') return;
        loadState().then(() => {
            if (!viewing() && admin === undefined) sessionStorage.setItem(key, st?.admin ? '1' : '0');
        });
    });

    $effect(() => {
        const onOpen = () => {
            if (st && !st.viewAs && st.admin) panel = true;
        };
        window.addEventListener('view-as:open', onOpen);
        return () => window.removeEventListener('view-as:open', onOpen);
    });

    async function send(mode: Mode | 'real'): Promise<boolean> {
        busy = true;
        err = '';
        try {
            const res = await fetch('/api/view-as', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode }),
            });
            const out = await res.json().catch(() => ({}));
            if (res.ok && out?.success) return true;
            err = out?.message || 'לא הצלחנו להחליף — נסו שוב';
        } catch {
            err = 'בעיית תקשורת — נסו שוב';
        }
        busy = false;
        return false;
    }

    // גולש מחובר — אותו דף נטען מחדש, כך רואים אותו בדיוק כמו אצל חבר/ה רגיל/ה
    async function member() {
        if (!busy && (await send('member'))) location.reload();
    }
    // אורח — לדף הבית (דף אישי היה שולח להתחברות, וכניסה להתחברות מבטלת את מצב האורח)
    async function guest() {
        if (!busy && (await send('guest'))) location.href = '/';
    }
    async function back() {
        if (!busy && (await send('real'))) location.reload();
    }
</script>

{#if st?.viewAs}
    <button
        type="button"
        class="vau on"
        data-notip
        onclick={back}
        disabled={busy}
        title={st.viewAs.mode === 'guest'
            ? 'כך רואה את האתר מבקר/ת שלא התחבר/ה. לחיצה מחזירה לחשבון שלך'
            : 'כך רואה את האתר חבר/ה רגיל/ה שהתחבר/ה (חשבון "גולש לדוגמה", בלי תפקידים ובלי תוכן). לקריאה בלבד: שום שינוי לא נשמר. לחיצה מחזירה לחשבון שלך'}
    >
        {st.viewAs.mode === 'guest' ? '👻 צופה כאורח' : '👤 צופה כגולש מחובר · קריאה בלבד'} · <u>חזרה</u>
        {#if err}<span class="err" role="alert">{err}</span>{/if}
    </button>
{:else if st?.admin}
    {#if panel}
        <button type="button" class="scrim" tabindex="-1" aria-label="סגירה" onclick={() => (panel = false)}></button>
        <div class="vap" role="menu" dir="rtl">
            <p class="head">צפה כ… (לקריאה בלבד)</p>
            <button
                type="button"
                class="row"
                disabled={busy}
                title='רואים את האתר כמו חבר/ה רגיל/ה שהתחבר/ה: חשבון "גולש לדוגמה" בלי תפקידים ובלי תוכן. שום שינוי לא נשמר'
                onclick={member}
            >
                <span aria-hidden="true">👤</span><span class="lbl">גולש מחובר</span>
            </button>
            <button type="button" class="row" disabled={busy} title="רואים את האתר כמו מבקר/ת שלא התחבר/ה" onclick={guest}>
                <span aria-hidden="true">👻</span><span class="lbl">אורח</span>
            </button>
            {#if err}<p class="err" role="alert">{err}</p>{/if}
        </div>
    {/if}
    <button type="button" class="vau" data-notip onclick={() => (panel = !panel)} aria-expanded={panel} title="לראות את האתר כמו גולש מחובר רגיל או כאורח — לקריאה בלבד">
        👁️ צפה כ…
    </button>
{/if}

<style>
    .vau {
        position: fixed;
        bottom: 10px;
        left: 10px;
        z-index: 90;
        max-width: calc(100vw - 20px);
        padding: 5px 11px;
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.45);
        background: rgba(15, 23, 42, 0.82);
        color: #e2e8f0;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.3;
        font-family: inherit;
        cursor: pointer;
        opacity: 0.6;
        transition: opacity 0.15s;
        direction: rtl;
    }
    .vau:hover,
    .vau:focus-visible,
    .vau[aria-expanded='true'] {
        opacity: 1;
    }
    .vau.on {
        opacity: 1;
        border-color: rgba(251, 191, 36, 0.7);
        background: rgba(69, 46, 3, 0.92);
        color: #fde68a;
    }
    .vau:disabled {
        cursor: wait;
    }
    .scrim {
        position: fixed;
        inset: 0;
        z-index: 91;
        background: transparent;
        border: 0;
    }
    .vap {
        position: fixed;
        bottom: 44px;
        left: 10px;
        z-index: 92;
        width: 200px;
        max-width: calc(100vw - 20px);
        padding: 6px;
        text-align: right;
        background: #fffaf3;
        color: #1e293b;
        border: 1px solid rgba(148, 163, 184, 0.5);
        border-radius: 14px;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.28);
        font-family: inherit;
    }
    .head {
        margin: 2px 6px 2px;
        font-size: 12px;
        font-weight: 800;
        color: #b45309;
    }
    .row {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 7px 8px;
        font: inherit;
        font-size: 12.5px;
        font-weight: 600;
        color: #1e293b;
        text-align: start;
        background: none;
        border: 0;
        border-radius: 9px;
        cursor: pointer;
    }
    .row:hover {
        background: rgba(148, 163, 184, 0.18);
    }
    .row:disabled {
        opacity: 0.6;
        cursor: wait;
    }
    .lbl {
        flex: 1;
        min-width: 0;
    }
    .err {
        display: block;
        margin: 4px 8px;
        font-size: 11px;
        font-weight: 700;
        color: #dc2626;
    }
    .vau .err {
        margin: 2px 0 0;
        color: #fca5a5;
    }
    @media print {
        .vau,
        .vap {
            display: none;
        }
    }
</style>
