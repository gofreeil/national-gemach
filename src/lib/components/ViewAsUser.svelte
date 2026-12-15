<script lang="ts">
    // "התחבר כ…" למנהלים — קובץ זהה בכל אתרי הרשת (המקור: ~/.claude/patterns/view-as/ViewAsUser.svelte).
    // השרת מחליף את הסשן עצמו לאדם שנבחר (או לאורח), לכן כל האתר נראה בדיוק כמו אצלו/ה, לקריאה בלבד.
    // כאן רק הבחירה והפס הצף: בצפייה — "צופה כ… · חזרה"; למנהל/ת — "התחבר כ…" שפותח רשימות.
    // השרת: /api/view-as (חוזה ב-~/.claude/patterns/view-as.md). עוגיית view_as_on (קריאה) = צפייה פעילה.
    // תפריט אחר (למשל ProfileQuickMenu) פותח את הבחירה עם: dispatchEvent(new Event('view-as:open'))
    let { admin = undefined, uid = '' }: { admin?: boolean; uid?: string | number | null } = $props();

    type List = { key: string; icon: string; label: string; tip?: string; search?: boolean };
    type Person = { id: string; name: string; sub?: string };
    type State = { admin: boolean; guestOk: boolean; viewAs: { guest: boolean; name: string } | null; lists: List[] };

    let st = $state<State | null>(null);
    let panel = $state(false);
    let open = $state<string | null>(null);
    let people = $state<Person[] | null>(null);
    let listErr = $state('');
    let q = $state('');
    let busy = $state(false);
    let err = $state('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seq = 0;

    const viewing = () => /(?:^|;\s*)view_as_on=/.test(document.cookie);

    async function loadState(): Promise<void> {
        try {
            const res = await fetch('/api/view-as');
            const out = res.ok ? await res.json() : null;
            st = out?.success ? { admin: !!out.admin, guestOk: !!out.guestOk, viewAs: out.viewAs ?? null, lists: out.lists ?? [] } : null;
        } catch {
            st = null; // בלי רשת — בלי פס
        }
    }

    $effect(() => {
        const id = uid ? String(uid) : '';
        // מבקר אנונימי בלי צפייה פעילה — אין מה לשאול (בלי בקשה לשרת בכל דף)
        if (!viewing() && (admin === false || (!id && admin === undefined))) return;
        // משתמש/ת רגיל/ה — פעם אחת ללשונית
        const key = `vau2:${id}`;
        if (!viewing() && admin === undefined && sessionStorage.getItem(key) === '0') return;
        loadState().then(() => {
            if (!viewing() && admin === undefined) sessionStorage.setItem(key, st?.admin || st?.guestOk ? '1' : '0');
        });
    });

    $effect(() => {
        const onOpen = () => {
            if (st && !st.viewAs && (st.admin || st.guestOk)) panel = true;
        };
        window.addEventListener('view-as:open', onOpen);
        return () => window.removeEventListener('view-as:open', onOpen);
    });

    async function load(key: string, query = '') {
        const my = ++seq;
        people = null;
        listErr = '';
        try {
            const res = await fetch(`/api/view-as?list=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}`);
            const out = await res.json().catch(() => ({}));
            if (my !== seq) return;
            if (!res.ok || !out?.success) {
                listErr = out?.message || 'הרשימה לא נטענה — נסו שוב';
                people = [];
                return;
            }
            people = out.people ?? [];
        } catch {
            if (my !== seq) return;
            listErr = 'בעיית תקשורת — נסו שוב';
            people = [];
        }
    }

    function toggle(l: List) {
        if (open === l.key) {
            open = null;
            return;
        }
        open = l.key;
        q = '';
        load(l.key);
    }

    function onSearch(key: string, value: string) {
        q = value;
        clearTimeout(timer);
        timer = setTimeout(() => load(key, q), 300);
    }

    async function send(body: Record<string, string>): Promise<boolean> {
        busy = true;
        err = '';
        try {
            const res = await fetch('/api/view-as', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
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

    // אותו דף נטען מחדש — כך רואים אותו בדיוק כמו אצל האדם שנבחר
    async function pick(p: Person) {
        if (!busy && (await send({ mode: 'as', userId: p.id }))) location.reload();
    }
    // אורח — לדף הבית (דף אישי היה שולח להתחברות, וכניסה להתחברות מבטלת את מצב האורח)
    async function guest() {
        if (!busy && (await send({ mode: 'guest' }))) location.href = '/';
    }
    async function back() {
        if (!busy && (await send({ mode: 'real' }))) location.reload();
    }
</script>

{#if st?.viewAs}
    <button
        type="button"
        class="vau on"
        data-notip
        onclick={back}
        disabled={busy}
        title={st.viewAs.guest
            ? 'כך רואה את האתר מבקר/ת שלא התחבר/ה. לחיצה מחזירה לחשבון שלך'
            : `כך בדיוק רואה את האתר ${st.viewAs.name}. לקריאה בלבד: שום שינוי לא נשמר ושום דבר לא נשלח בשמו/ה. לחיצה מחזירה לחשבון שלך`}
    >
        {st.viewAs.guest ? '👻 צופה כאורח' : `👁️ צופה כ${st.viewAs.name} · קריאה בלבד`} · <u>חזרה</u>
        {#if err}<span class="err" role="alert">{err}</span>{/if}
    </button>
{:else if st && (st.admin || st.guestOk)}
    {#if panel}
        <button type="button" class="scrim" tabindex="-1" aria-label="סגירה" onclick={() => (panel = false)}></button>
        <div class="vap" role="menu" dir="rtl">
            <p class="head">התחבר כ… (לקריאה בלבד)</p>
            <p class="note">רואים את האתר בדיוק כמו האדם שבוחרים. שום שינוי לא נשמר בשמו/ה.</p>
            {#if st.admin}
                {#each st.lists as l (l.key)}
                    <button type="button" class="row" aria-expanded={open === l.key} disabled={busy} title={l.tip ?? ''} onclick={() => toggle(l)}>
                        <span aria-hidden="true">{l.icon}</span><span class="lbl">{l.label}</span><span class="chev" aria-hidden="true">{open === l.key ? '▴' : '▾'}</span>
                    </button>
                    {#if open === l.key}
                        <div class="list">
                            {#if l.search}
                                <!-- svelte-ignore a11y_autofocus -->
                                <input class="search" type="search" value={q} oninput={(e) => onSearch(l.key, e.currentTarget.value)} placeholder="שם, אימייל או טלפון" aria-label="חיפוש" maxlength="80" autofocus />
                            {/if}
                            {#if people === null}
                                <p class="note">טוען...</p>
                            {:else if listErr}
                                <p class="err" role="alert">{listErr}</p>
                            {:else if !people.length}
                                <p class="note">{l.search && q.trim().length < 2 ? 'הקלידו לפחות 2 אותיות' : 'לא נמצא אף אחד שאפשר לצפות בשמו'}</p>
                            {:else}
                                {#each people as p (p.id)}
                                    <button type="button" class="person" disabled={busy} onclick={() => pick(p)}>
                                        <span class="pn">{p.name}</span>{#if p.sub}<span class="ps" dir="auto">{p.sub}</span>{/if}
                                    </button>
                                {/each}
                            {/if}
                        </div>
                    {/if}
                {/each}
            {/if}
            {#if st.guestOk}
                <button type="button" class="row" disabled={busy} title="רואים את האתר כמו מבקר/ת שלא התחבר/ה" onclick={guest}>
                    <span aria-hidden="true">👻</span><span class="lbl">הכנס כאורח</span>
                </button>
            {/if}
            {#if err}<p class="err" role="alert">{err}</p>{/if}
        </div>
    {/if}
    <button type="button" class="vau" data-notip onclick={() => (panel = !panel)} aria-expanded={panel} title="לראות את האתר בדיוק כמו אדם אחר (מנהל/ת, משתמש/ת) או כאורח — לקריאה בלבד">
        👁️ התחבר כ…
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
        width: 260px;
        max-width: calc(100vw - 20px);
        max-height: 65vh;
        overflow-y: auto;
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
        margin: 2px 6px 0;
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
    .row:disabled,
    .person:disabled {
        opacity: 0.6;
        cursor: wait;
    }
    .lbl {
        flex: 1;
        min-width: 0;
    }
    .chev {
        color: #b45309;
        font-weight: 900;
    }
    .list {
        margin: 2px 20px 4px 4px;
        max-height: 230px;
        overflow-y: auto;
        border-inline-start: 2px solid rgba(148, 163, 184, 0.5);
    }
    .search {
        display: block;
        width: calc(100% - 8px);
        margin: 2px 4px 4px;
        padding: 4px 8px;
        font: inherit;
        font-size: 12px;
        color: #1e293b;
        background: #fff;
        border: 1px solid rgba(148, 163, 184, 0.6);
        border-radius: 8px;
    }
    .person {
        display: block;
        width: 100%;
        padding: 5px 8px;
        font: inherit;
        font-size: 12px;
        color: #334155;
        text-align: start;
        background: none;
        border: 0;
        border-radius: 7px;
        cursor: pointer;
    }
    .person:hover {
        background: rgba(148, 163, 184, 0.18);
    }
    .pn {
        display: block;
        font-weight: 700;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .ps {
        display: block;
        font-size: 10.5px;
        color: #64748b;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .note {
        margin: 4px 8px;
        font-size: 11px;
        color: #64748b;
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
